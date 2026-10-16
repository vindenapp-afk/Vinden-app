import {
  ConflictException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { MediaKind, Prisma } from '@prisma/client';
import { PrismaService } from '../../lib/db/prisma.service';
import { StorageService } from '../../lib/storage/storage.service';
import { withTransaction } from '../../lib/db/transaction.helper';
import { EventDispatcher } from '../../lib/queue/event-dispatcher.service';
import { createDomainEvent } from '../../lib/domain/events/event-factory';
import { generateId } from '../../lib/db/id.helper';
import { fileReport } from '../../lib/reports/report.helper';
import { getCompanyRole, assertAdmin } from '../../lib/company-access';
import { PeopleService } from './people.service';
import { CreateCompanyDto, ReportCompanyDto, UpdateCompanyDto } from './schemas/company.schema';

// Safety caps for lists the v1 API returns whole (no cursor). Far above
// realistic sizes, so responses are unchanged in practice; they stop one
// request from loading an unbounded table. Paginating these is a breaking
// change, proposed in docs/api/API-AUDIT.md (B4).
const MAX_MY_COMPANIES = 100;

const VISUAL_KINDS: MediaKind[] = ['company_logo', 'company_banner', 'post_media', 'cover_image'];

/**
 * Stage 8 (WS3.2–3.5) — owner of all `companies` + child-collection + follow
 * writes. Create/get/patch/soft-delete, mine-list, follow toggle + counter,
 * report. Members/people/overview/recruiting/interviews live in sibling
 * services; this one holds the company row invariants (name uniqueness, media
 * validation, creator-becomes-admin).
 */
@Injectable()
export class CompanyService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly dispatcher: EventDispatcher,
    private readonly people: PeopleService,
  ) {}

  // ---- Create -------------------------------------------------------------

  async create(userId: string, dto: CreateCompanyDto) {
    await this.validateMedia(userId, dto.logoMediaId, ['company_logo']);
    await this.validateMedia(userId, dto.bannerMediaId, ['company_banner']);
    await this.validateCultureMedia(userId, dto.cultureMediaIds ?? []);

    await this.assertNameFree(dto.name, null);

    const companyId = generateId();
    const industryTags = dedupeLower(dto.industryTags ?? []);
    const locations = dedupe(dto.locations ?? []);
    const benefits = dedupe(dto.benefits ?? []);

    try {
      await withTransaction(this.prisma, async (tx) => {
        await tx.company.create({
          data: {
            id: companyId,
            name: dto.name,
            logoMediaId: dto.logoMediaId ?? null,
            bannerMediaId: dto.bannerMediaId ?? null,
            tagline: dto.tagline ?? null,
            description: dto.description ?? null,
            industryTags,
            size: dto.size ?? null,
            companyType: dto.companyType ?? null,
            websiteUrl: dto.websiteUrl ?? null,
            investmentStage: dto.investmentStage ?? null,
            createdBy: userId,
          },
        });
        await this.writeChildCollections(tx, companyId, {
          locations,
          socialLinks: dto.socialLinks,
          benefits,
          cultureMediaIds: dto.cultureMediaIds,
        });
        // Creator becomes admin in the same transaction.
        await tx.companyMember.create({
          data: { companyId, userId, role: 'admin', title: 'Founder' },
        });
      });
    } catch (err) {
      // The partial unique index backstops a name race the app check missed.
      if (this.isUnique(err)) throw new ConflictException('company_name_taken');
      throw err;
    }

    await this.dispatcher.emit(
      createDomainEvent('company.created', 'company', companyId, userId, {
        companyId,
        name: dto.name,
        createdBy: userId,
      }),
    );
    return this.getHeader(userId, companyId);
  }

  // ---- Reads --------------------------------------------------------------

  /** README "Company Listing" = the viewer's own admin companies. */
  async mine(userId: string) {
    const rows = await this.prisma.company.findMany({
      where: { deletedAt: null, members: { some: { userId, role: 'admin' } } },
      orderBy: { createdAt: 'desc' },
      take: MAX_MY_COMPANIES,
      select: {
        id: true,
        name: true,
        tagline: true,
        description: true,
        logoMediaId: true,
        bannerMediaId: true,
        industryTags: true,
        followerCount: true,
        _count: { select: { members: true } },
      },
    });
    const urls = await this.mediaUrls(rows.flatMap((r) => [r.logoMediaId, r.bannerMediaId]));
    return {
      items: rows.map((r) => ({
        id: r.id,
        name: r.name,
        tagline: r.tagline,
        description: r.description,
        logoUrl: r.logoMediaId ? (urls.get(r.logoMediaId) ?? null) : null,
        bannerUrl: r.bannerMediaId ? (urls.get(r.bannerMediaId) ?? null) : null,
        industryTags: (r.industryTags as string[]) ?? [],
        followerCount: r.followerCount,
        memberCount: r._count.members,
      })),
    };
  }

  /** Company header (GET /companies/:id). Live or 404. */
  async getHeader(viewerId: string, companyId: string) {
    const company = await this.loadLive(companyId);
    const [urls, employeeCount, follow, role, mutuals, locations] = await Promise.all([
      this.mediaUrls([company.logoMediaId, company.bannerMediaId]),
      this.prisma.companyMember.count({ where: { companyId } }),
      this.prisma.companyFollow.findUnique({
        where: { companyId_userId: { companyId, userId: viewerId } },
      }),
      getCompanyRole(this.prisma, companyId, viewerId),
      this.people.mutualPreview(viewerId, companyId),
      this.prisma.companyLocation.findMany({ where: { companyId }, select: { location: true } }),
    ]);
    return {
      id: company.id,
      name: company.name,
      tagline: company.tagline,
      description: company.description,
      logoUrl: company.logoMediaId ? (urls.get(company.logoMediaId) ?? null) : null,
      bannerUrl: company.bannerMediaId ? (urls.get(company.bannerMediaId) ?? null) : null,
      industryTags: (company.industryTags as string[]) ?? [],
      locations: locations.map((l) => l.location),
      employeeCount,
      followerCount: company.followerCount,
      isVerified: company.isVerified, // always false in V1 (README unverified badge)
      viewer: { isFollowing: !!follow, role },
      mutualConnections: mutuals,
    };
  }

  // ---- Update -------------------------------------------------------------

  async update(userId: string, companyId: string, dto: UpdateCompanyDto) {
    await this.loadLive(companyId);
    await assertAdmin(this.prisma, companyId, userId);

    if (dto.name !== undefined) await this.assertNameFree(dto.name, companyId);
    await this.validateMedia(userId, dto.logoMediaId, ['company_logo']);
    await this.validateMedia(userId, dto.bannerMediaId, ['company_banner']);
    await this.validateCultureMedia(userId, dto.cultureMediaIds ?? []);

    const changedFields: string[] = [];
    const data: Prisma.CompanyUpdateInput = {};
    const scalar: [keyof UpdateCompanyDto, keyof Prisma.CompanyUpdateInput][] = [
      ['name', 'name'],
      ['logoMediaId', 'logoMediaId'],
      ['bannerMediaId', 'bannerMediaId'],
      ['tagline', 'tagline'],
      ['description', 'description'],
      ['size', 'size'],
      ['companyType', 'companyType'],
      ['websiteUrl', 'websiteUrl'],
      ['investmentStage', 'investmentStage'],
    ];
    for (const [from, to] of scalar) {
      if (dto[from] !== undefined) {
        (data as any)[to] = dto[from];
        changedFields.push(from);
      }
    }
    if (dto.industryTags !== undefined) {
      data.industryTags = dedupeLower(dto.industryTags);
      changedFields.push('industryTags');
    }

    try {
      await withTransaction(this.prisma, async (tx) => {
        if (Object.keys(data).length > 0) {
          await tx.company.update({ where: { id: companyId }, data });
        }
        // Full-replace each provided child collection atomically.
        if (dto.locations !== undefined) {
          await tx.companyLocation.deleteMany({ where: { companyId } });
          changedFields.push('locations');
        }
        if (dto.socialLinks !== undefined) {
          await tx.companySocialLink.deleteMany({ where: { companyId } });
          changedFields.push('socialLinks');
        }
        if (dto.benefits !== undefined) {
          await tx.companyBenefit.deleteMany({ where: { companyId } });
          changedFields.push('benefits');
        }
        if (dto.cultureMediaIds !== undefined) {
          await tx.companyCultureMedia.deleteMany({ where: { companyId } });
          changedFields.push('cultureMedia');
        }
        await this.writeChildCollections(tx, companyId, {
          locations: dto.locations !== undefined ? dedupe(dto.locations) : undefined,
          socialLinks: dto.socialLinks,
          benefits: dto.benefits !== undefined ? dedupe(dto.benefits) : undefined,
          cultureMediaIds: dto.cultureMediaIds,
        });
      });
    } catch (err) {
      if (this.isUnique(err)) throw new ConflictException('company_name_taken');
      throw err;
    }

    await this.dispatcher.emit(
      createDomainEvent('company.updated', 'company', companyId, userId, {
        companyId,
        changedFields,
      }),
    );
    return this.getHeader(userId, companyId);
  }

  // ---- Delete -------------------------------------------------------------

  async remove(userId: string, companyId: string) {
    await this.loadLive(companyId);
    await assertAdmin(this.prisma, companyId, userId);
    await this.prisma.company.update({
      where: { id: companyId },
      data: { deletedAt: new Date() },
    });
    await this.dispatcher.emit(
      createDomainEvent('company.deleted', 'company', companyId, userId, { companyId }),
    );
    return { success: true };
  }

  // ---- Follow (WS3.4) -----------------------------------------------------

  /**
   * Follow/unfollow. `desired` is the state the caller wants (the request body's
   * `following`); passing it makes the call idempotent, so a retry or a double
   * tap can't land on the opposite state. Omitted → plain toggle.
   */
  async toggleFollow(userId: string, companyId: string, desired?: boolean) {
    await this.loadLive(companyId);
    const existing = await this.prisma.companyFollow.findUnique({
      where: { companyId_userId: { companyId, userId } },
    });
    if (desired !== undefined && desired === !!existing) return { following: desired };
    if (existing) {
      await withTransaction(this.prisma, async (tx) => {
        await tx.companyFollow.delete({ where: { companyId_userId: { companyId, userId } } });
        await tx.$executeRaw`
          UPDATE "companies" SET "follower_count" = GREATEST(0, "follower_count" - 1)
          WHERE "id" = ${companyId}::uuid`;
      });
      return { following: false };
    }
    try {
      await withTransaction(this.prisma, async (tx) => {
        await tx.companyFollow.create({ data: { companyId, userId } });
        await tx.$executeRaw`
          UPDATE "companies" SET "follower_count" = "follower_count" + 1
          WHERE "id" = ${companyId}::uuid`;
      });
    } catch (err) {
      if (this.isUnique(err)) return { following: true }; // double-tap race
      throw err;
    }
    await this.dispatcher.emit(
      createDomainEvent('company.followed', 'company', companyId, userId, {
        companyId,
        followerId: userId,
      }),
    );
    return { following: true };
  }

  // ---- Report (WS3.5) -----------------------------------------------------

  async report(userId: string, companyId: string, dto: ReportCompanyDto) {
    await this.loadLive(companyId);
    const { created } = await fileReport(this.prisma, {
      reporterId: userId,
      entityType: 'company',
      entityId: companyId,
      communityId: null,
      reason: dto.reason,
      detail: dto.detail,
    });
    if (created) {
      await this.dispatcher.emit(
        createDomainEvent('company.reported', 'company', companyId, userId, {
          companyId,
          reporterId: userId,
        }),
      );
    }
    return { success: true, ...(created ? {} : { warning: 'Already reported' }) };
  }

  // ---- Shared helpers -----------------------------------------------------

  private async loadLive(companyId: string) {
    const company = await this.prisma.company.findFirst({
      where: { id: companyId, deletedAt: null },
    });
    if (!company) throw new NotFoundException('company_not_found');
    return company;
  }

  private async assertNameFree(name: string, exceptId: string | null) {
    const rows = await this.prisma.$queryRaw<{ id: string }[]>`
      SELECT id FROM companies
      WHERE lower(name) = lower(${name}) AND deleted_at IS NULL
      LIMIT 1`;
    if (rows.length > 0 && rows[0].id !== exceptId) {
      throw new ConflictException('company_name_taken');
    }
  }

  private async validateMedia(userId: string, mediaId: string | undefined, kinds: MediaKind[]) {
    if (!mediaId) return;
    const media = await this.prisma.mediaAsset.findUnique({
      where: { id: mediaId },
      select: { ownerUserId: true, kind: true, status: true },
    });
    if (!media || media.ownerUserId !== userId) {
      throw new UnprocessableEntityException('media_not_found');
    }
    if (!kinds.includes(media.kind)) throw new UnprocessableEntityException('media_wrong_kind');
    if (media.status !== 'ready') throw new UnprocessableEntityException('media_not_ready');
  }

  private async validateCultureMedia(userId: string, mediaIds: string[]) {
    if (mediaIds.length === 0) return;
    if (new Set(mediaIds).size !== mediaIds.length) {
      throw new UnprocessableEntityException('duplicate_culture_media');
    }
    const media = await this.prisma.mediaAsset.findMany({
      where: { id: { in: mediaIds } },
      select: { id: true, ownerUserId: true, kind: true, status: true },
    });
    if (media.length !== mediaIds.length) throw new UnprocessableEntityException('media_not_found');
    for (const m of media) {
      if (m.ownerUserId !== userId) throw new UnprocessableEntityException('media_not_found');
      if (!VISUAL_KINDS.includes(m.kind))
        throw new UnprocessableEntityException('media_wrong_kind');
      if (m.status !== 'ready') throw new UnprocessableEntityException('media_not_ready');
    }
  }

  private async writeChildCollections(
    tx: Prisma.TransactionClient,
    companyId: string,
    data: {
      locations?: string[];
      socialLinks?: { platform: string; url: string }[];
      benefits?: string[];
      cultureMediaIds?: string[];
    },
  ) {
    if (data.locations && data.locations.length > 0) {
      await tx.companyLocation.createMany({
        data: data.locations.map((location) => ({ companyId, location })),
      });
    }
    if (data.socialLinks && data.socialLinks.length > 0) {
      await tx.companySocialLink.createMany({
        data: data.socialLinks.map((s) => ({
          companyId,
          platform: s.platform as any,
          url: s.url,
        })),
      });
    }
    if (data.benefits && data.benefits.length > 0) {
      await tx.companyBenefit.createMany({
        data: data.benefits.map((benefit) => ({ companyId, benefit })),
      });
    }
    if (data.cultureMediaIds && data.cultureMediaIds.length > 0) {
      await tx.companyCultureMedia.createMany({
        data: data.cultureMediaIds.map((mediaId, ordinal) => ({ companyId, mediaId, ordinal })),
      });
    }
  }

  /** Resolve media ids to CDN URLs (public brand content). */
  async mediaUrls(mediaIds: (string | null)[]): Promise<Map<string, string>> {
    const ids = [...new Set(mediaIds.filter((m): m is string => !!m))];
    const out = new Map<string, string>();
    if (ids.length === 0) return out;
    const media = await this.prisma.mediaAsset.findMany({
      where: { id: { in: ids } },
      select: { id: true, storageKey: true },
    });
    // Derive from storage_key rather than trusting the stored cdn_url: that
    // column is frozen at presign time and rots if the origin host changes.
    for (const m of media) out.set(m.id, this.storage.getCdnUrl(m.storageKey));
    return out;
  }

  private isUnique(err: unknown): boolean {
    return err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002';
  }
}

function dedupe(values: string[]): string[] {
  return [...new Set(values.map((v) => v.trim()).filter((v) => v.length > 0))];
}

function dedupeLower(values: string[]): string[] {
  return [...new Set(values.map((v) => v.trim().toLowerCase()).filter((v) => v.length > 0))];
}
