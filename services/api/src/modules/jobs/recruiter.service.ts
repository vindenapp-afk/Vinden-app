import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../infra/db/prisma.service';
import { CARD_COLS, CardRow, DiscoveryService } from './discovery.service';

export interface ApplicantListParams {
  status?: string;
  cursor?: string;
  limit?: number;
}

export interface PanelListParams {
  tab?: 'all' | 'active' | 'draft' | 'closed' | 'paused';
  window?: '7' | '30' | '90' | 'all';
  cursor?: string;
  limit?: number;
}

/**
 * Stage 8 (WS5.2/WS6.1) — recruiter-facing jobs reads. Authz-free: the company
 * module asserts recruiter + job-ownership first, then calls these. Applicant
 * ranking uses the Stage-7 `(job_id, match_score DESC)` index; NULLS-LAST is
 * modelled as `COALESCE(match_score, -1)` so keyset pagination stays clean.
 */
@Injectable()
export class RecruiterJobsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly discovery: DiscoveryService,
  ) {}

  // ---- Applicant list (ranked) -------------------------------------------

  async listApplicants(jobId: string, params: ApplicantListParams) {
    const limit = params.limit ?? 20;
    const cursor = decodeApplicantCursor(params.cursor);
    const statusFilter = this.applicantStatusFilter(params.status);
    const keyset = cursor
      ? Prisma.sql`AND (COALESCE(a.match_score, -1), a.applied_at, a.id) < (${cursor.eff}, ${cursor.at}::timestamptz, ${cursor.id}::uuid)`
      : Prisma.empty;

    const rows = await this.prisma.$queryRaw<
      {
        id: string;
        applicantId: string;
        status: string;
        matchScore: number | null;
        appliedAt: Date;
        eff: number;
      }[]
    >`
      SELECT a.id AS "id", a.applicant_id AS "applicantId", a.status AS "status",
             a.match_score AS "matchScore", a.applied_at AS "appliedAt",
             COALESCE(a.match_score, -1) AS "eff"
      FROM job_applications a
      WHERE a.job_id = ${jobId}::uuid
        ${statusFilter}
        ${keyset}
      ORDER BY COALESCE(a.match_score, -1) DESC, a.applied_at DESC, a.id DESC
      LIMIT ${limit + 1}`;

    let nextCursor: string | undefined;
    if (rows.length > limit) {
      const last = rows[limit - 1];
      nextCursor = encodeApplicantCursor(last.eff, last.appliedAt, last.id);
      rows.length = limit;
    }

    // Batch-load applicant identity + latest experience (deleted → profile null).
    const applicantIds = [...new Set(rows.map((r) => r.applicantId))];
    const [users, experiences] = await Promise.all([
      this.prisma.user.findMany({
        where: { id: { in: applicantIds }, deletedAt: null },
        select: { id: true, firstName: true, lastName: true, avatarUrl: true, headline: true },
      }),
      this.prisma.userExperience.findMany({
        where: { userId: { in: applicantIds } },
        orderBy: [{ isCurrent: 'desc' }, { startDate: 'desc' }],
        select: { userId: true, jobTitle: true, company: true },
      }),
    ]);
    const userById = new Map(users.map((u) => [u.id, u]));
    const latestExp = new Map<string, { jobTitle: string; company: string | null }>();
    for (const e of experiences) {
      if (!latestExp.has(e.userId))
        latestExp.set(e.userId, { jobTitle: e.jobTitle, company: e.company });
    }

    const items = rows.map((r) => {
      const u = userById.get(r.applicantId);
      const exp = latestExp.get(r.applicantId);
      return {
        applicationId: r.id,
        status: r.status,
        matchScore: r.matchScore,
        appliedAt: r.appliedAt,
        profile: u
          ? {
              userId: u.id,
              name: [u.firstName, u.lastName].filter(Boolean).join(' ').trim() || null,
              avatarUrl: u.avatarUrl,
              headline: u.headline,
              currentRole: exp ? [exp.jobTitle, exp.company].filter(Boolean).join(' · ') : null,
            }
          : null, // "Profile unavailable" (deleted account)
      };
    });
    return { items, nextCursor };
  }

  private applicantStatusFilter(status: string | undefined): Prisma.Sql {
    if (!status || status === 'all') return Prisma.empty;
    const mapped = status === 'new' ? 'applied' : status;
    return Prisma.sql`AND a.status = ${mapped}::application_status`;
  }

  // ---- Applicant core (recruiter) ----------------------------------------

  /** Raw application + job/company meta + score breakdown. Full assembly (profile
   *  snapshot + résumé presign) happens company-side in recruiting.service. */
  /** The application, only while its job and company are live (else 404). */
  async getApplicationCore(applicationId: string) {
    const app = await this.prisma.jobApplication.findFirst({
      where: {
        id: applicationId,
        job: { deletedAt: null, company: { deletedAt: null } },
      },
      select: {
        id: true,
        applicantId: true,
        status: true,
        coverLetter: true,
        resumeMediaId: true,
        matchScore: true,
        skillMatchScore: true,
        portfolioRelevanceScore: true,
        experienceLevelScore: true,
        profileCompletenessScore: true,
        appliedAt: true,
        job: {
          select: { id: true, companyId: true, roleTitle: true },
        },
      },
    });
    if (!app) throw new NotFoundException('application_not_found');
    return app;
  }

  // ---- Panel list ---------------------------------------------------------

  async listJobsForPanel(companyId: string, params: PanelListParams) {
    const limit = params.limit ?? 20;
    const cursor = decodePanelCursor(params.cursor);
    const tab = params.tab ?? 'all';
    const statusFilter =
      tab === 'all' ? Prisma.empty : Prisma.sql`AND j.status = ${tab}::job_status`;
    const windowFilter =
      !params.window || params.window === 'all'
        ? Prisma.empty
        : Prisma.sql`AND j.created_at >= now() - ${`${params.window} days`}::interval`;
    const keyset = cursor
      ? Prisma.sql`AND (j.created_at, j.id) < (${cursor.ts}::timestamptz, ${cursor.id}::uuid)`
      : Prisma.empty;

    const rows = await this.prisma.$queryRaw<
      {
        id: string;
        roleTitle: string;
        status: string;
        urgency: string;
        postedAt: Date | null;
        createdAt: Date;
        hiringContactId: string;
        applicantCount: bigint;
      }[]
    >`
      SELECT j.id AS "id", j.role_title AS "roleTitle", j.status AS "status",
             j.urgency AS "urgency", j.posted_at AS "postedAt", j.created_at AS "createdAt",
             j.hiring_contact_id AS "hiringContactId",
             (SELECT count(*) FROM job_applications a WHERE a.job_id = j.id) AS "applicantCount"
      FROM jobs j
      WHERE j.company_id = ${companyId}::uuid AND j.deleted_at IS NULL
        ${statusFilter}
        ${windowFilter}
        ${keyset}
      ORDER BY j.created_at DESC, j.id DESC
      LIMIT ${limit + 1}`;

    let nextCursor: string | undefined;
    if (rows.length > limit) {
      const last = rows[limit - 1];
      nextCursor = encodePanelCursor(last.createdAt, last.id);
      rows.length = limit;
    }

    // Hiring-contact display cards, batched.
    const contactIds = [...new Set(rows.map((r) => r.hiringContactId))];
    const contacts = await this.prisma.user.findMany({
      where: { id: { in: contactIds } },
      select: { id: true, firstName: true, lastName: true, avatarUrl: true },
    });
    const contactById = new Map(contacts.map((c) => [c.id, c]));

    const items = rows.map((r) => {
      const c = contactById.get(r.hiringContactId);
      return {
        jobId: r.id,
        roleTitle: r.roleTitle,
        status: r.status,
        urgency: r.urgency,
        applicantCount: Number(r.applicantCount),
        postedAt: r.postedAt,
        createdAt: r.createdAt,
        hiringContact: c
          ? {
              userId: c.id,
              name: [c.firstName, c.lastName].filter(Boolean).join(' ').trim() || null,
              avatarUrl: c.avatarUrl,
            }
          : null,
      };
    });
    return { items, nextCursor };
  }

  /** Read-time status counts for the admin job-summary header. */
  async applicantCounts(jobId: string) {
    const rows = await this.prisma.jobApplication.groupBy({
      by: ['status'],
      where: { jobId },
      _count: { _all: true },
    });
    const counts: Record<string, number> = {
      total: 0,
      applied: 0,
      under_review: 0,
      shortlisted: 0,
      interview: 0,
      offered: 0,
      rejected: 0,
    };
    for (const r of rows) {
      counts[r.status] = r._count._all;
      counts.total += r._count._all;
    }
    return counts;
  }

  // ---- Public Jobs tab ----------------------------------------------------

  async listActiveByCompany(
    viewerId: string,
    companyId: string,
    params: { cursor?: string; limit?: number },
  ) {
    const limit = params.limit ?? 20;
    const cursor = decodePanelCursor(params.cursor); // (posted_at, id)
    const keyset = cursor
      ? Prisma.sql`AND (j.posted_at, j.id) < (${cursor.ts}::timestamptz, ${cursor.id}::uuid)`
      : Prisma.empty;

    const rows = await this.prisma.$queryRaw<CardRow[]>`
      SELECT ${CARD_COLS}
      FROM jobs j
      JOIN companies c ON c.id = j.company_id
      JOIN users hc ON hc.id = j.hiring_contact_id
      WHERE j.company_id = ${companyId}::uuid
        AND j.deleted_at IS NULL AND c.deleted_at IS NULL AND j.status = 'active'
        ${keyset}
      ORDER BY j.posted_at DESC, j.id DESC
      LIMIT ${limit + 1}`;

    let nextCursor: string | undefined;
    if (rows.length > limit) {
      const last = rows[limit - 1];
      nextCursor = encodePanelCursor(last.postedAt ?? new Date(0), last.id);
      rows.length = limit;
    }
    const resumeKeywords = await this.viewerResumeKeywords(viewerId);
    const items = await this.discovery.hydrateCards(viewerId, rows, resumeKeywords);
    return { items, nextCursor };
  }

  private async viewerResumeKeywords(userId: string): Promise<string[]> {
    const row = await this.prisma.candidateResume.findUnique({
      where: { userId },
      select: { keywords: true },
    });
    return ((row?.keywords as string[]) ?? []).map((k) => k.toLowerCase());
  }
}

// ---- Cursors ----

function encodeApplicantCursor(eff: number, at: Date, id: string): string {
  return Buffer.from(`${eff}|${at.toISOString()}|${id}`).toString('base64url');
}
function decodeApplicantCursor(
  raw: string | undefined,
): { eff: number; at: string; id: string } | null {
  if (!raw) return null;
  const parts = Buffer.from(raw, 'base64url').toString('utf8').split('|');
  if (parts.length !== 3) throw new BadRequestException('Invalid cursor');
  const eff = Number(parts[0]);
  if (!Number.isInteger(eff)) throw new BadRequestException('Invalid cursor');
  return { eff, at: parts[1], id: parts[2] };
}

function encodePanelCursor(ts: Date, id: string): string {
  return Buffer.from(`${ts.toISOString()}|${id}`).toString('base64url');
}
function decodePanelCursor(raw: string | undefined): { ts: string; id: string } | null {
  if (!raw) return null;
  const decoded = Buffer.from(raw, 'base64url').toString('utf8');
  const sep = decoded.lastIndexOf('|');
  if (sep === -1) throw new BadRequestException('Invalid cursor');
  const ts = decoded.slice(0, sep);
  const id = decoded.slice(sep + 1);
  if (!ts || !id) throw new BadRequestException('Invalid cursor');
  return { ts, id };
}
