import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../lib/db/prisma.service';
import { StorageService } from '../../lib/storage/storage.service';
import { ContentService } from '../content';
import { EventsService } from '../events';
import { RecruiterJobsService } from '../jobs';
import { ListQueryDto } from './schemas/company.schema';

const RAIL_LIMIT = 10;

/**
 * Stage 8 (WS4.2–4.4) — public company profile tabs. Overview rails are backed
 * by the relevant module barrels filtered to company_id (arch §15.3); the Jobs
 * tab reuses the Stage-7 seeker card via the jobs barrel; About round-trips the
 * creation form.
 */
@Injectable()
export class OverviewService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly content: ContentService,
    private readonly events: EventsService,
    private readonly recruiterJobs: RecruiterJobsService,
  ) {}

  // ---- Jobs tab (public) --------------------------------------------------

  async jobsTab(viewerId: string, companyId: string, dto: ListQueryDto) {
    await this.assertLive(companyId);
    return this.recruiterJobs.listActiveByCompany(viewerId, companyId, dto);
  }

  // ---- Overview tab -------------------------------------------------------

  async overview(_viewerId: string, companyId: string) {
    await this.assertLive(companyId);
    const [highlights, posts, blogs, events] = await Promise.all([
      this.content.listCompanyRail(companyId, 'highlight', RAIL_LIMIT),
      this.content.listCompanyRail(companyId, 'post', RAIL_LIMIT),
      this.content.listCompanyRail(companyId, 'blog', RAIL_LIMIT),
      this.events.listUpcomingByCompany(companyId, RAIL_LIMIT),
    ]);
    return {
      highlights: await this.hydrateRail(highlights),
      posts: await this.hydrateRail(posts),
      blogs: await this.hydrateRail(blogs),
      events,
      communities: [], // deferred — no company↔community association exists (§0, Appendix C #6)
    };
  }

  // ---- About tab ----------------------------------------------------------

  async about(_viewerId: string, companyId: string) {
    const company = await this.prisma.company.findFirst({
      where: { id: companyId, deletedAt: null },
      include: {
        locations: { select: { location: true } },
        socialLinks: { select: { platform: true, url: true } },
        benefits: { select: { benefit: true } },
        cultureMedia: { orderBy: { ordinal: 'asc' }, select: { mediaId: true, ordinal: true } },
        _count: { select: { members: true } },
      },
    });
    if (!company) throw new NotFoundException('company_not_found');

    const cultureUrls = await this.mediaUrls(company.cultureMedia.map((c) => c.mediaId));

    return {
      description: company.description,
      industryTags: (company.industryTags as string[]) ?? [],
      locations: company.locations.map((l) => l.location),
      size: company.size,
      companyType: company.companyType,
      investmentStage: company.investmentStage,
      websiteUrl: company.websiteUrl,
      socialLinks: company.socialLinks,
      benefits: company.benefits.map((b) => b.benefit),
      cultureMedia: company.cultureMedia.map((c) => ({
        mediaId: c.mediaId,
        url: cultureUrls.get(c.mediaId) ?? null, // public brand content — CDN (unlike résumés)
      })),
      followerCount: company.followerCount,
      memberCount: company._count.members,
    };
  }

  // ---- Helpers ------------------------------------------------------------

  /** Attach a lightweight job summary to share-job cards (post_type='job'). */
  private async hydrateRail(
    posts: {
      id: string;
      postType: string;
      contentText: string | null;
      jobId: string | null;
      companyId: string | null;
      createdAt: Date;
    }[],
  ) {
    const jobIds = [...new Set(posts.filter((p) => p.jobId).map((p) => p.jobId as string))];
    const jobs =
      jobIds.length > 0
        ? await this.prisma.job.findMany({
            where: { id: { in: jobIds } },
            select: { id: true, roleTitle: true, status: true, deletedAt: true },
          })
        : [];
    const jobById = new Map(jobs.map((j) => [j.id, j]));
    return posts.map((p) => {
      const job = p.jobId ? jobById.get(p.jobId) : undefined;
      return {
        postId: p.id,
        postType: p.postType,
        contentText: p.contentText,
        createdAt: p.createdAt,
        job: job
          ? {
              jobId: job.id,
              roleTitle: job.roleTitle,
              status: job.status,
              // README "Job deleted → remove references": the card renders a
              // "no longer available" state when the underlying job is gone/closed.
              available: !job.deletedAt && job.status === 'active',
            }
          : p.jobId
            ? { jobId: p.jobId, available: false }
            : null,
      };
    });
  }

  private async mediaUrls(mediaIds: string[]): Promise<Map<string, string>> {
    const ids = [...new Set(mediaIds)];
    const out = new Map<string, string>();
    if (ids.length === 0) return out;
    const media = await this.prisma.mediaAsset.findMany({
      where: { id: { in: ids } },
      select: { id: true, storageKey: true },
    });
    // Derive from storage_key (see CompanyService.mediaUrls).
    for (const m of media) out.set(m.id, this.storage.getCdnUrl(m.storageKey));
    return out;
  }

  private async assertLive(companyId: string) {
    const company = await this.prisma.company.findFirst({
      where: { id: companyId, deletedAt: null },
      select: { id: true },
    });
    if (!company) throw new NotFoundException('company_not_found');
  }
}
