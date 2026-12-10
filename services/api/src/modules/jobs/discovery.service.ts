import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../infra/db/prisma.service';
import { StorageService } from '../../infra/storage/storage.service';
import { EventDispatcher } from '../../infra/queue/event-dispatcher.service';
import { createDomainEvent } from '../../infra/events/event-factory';
import { fileReport } from '../../domain/reports/report.helper';
import { expandSkillVariants } from './matching/skill-aliases';
import { MatchFeedService } from './match-feed.service';
import { ListJobsDto, ReportJobDto, PREF_TO_COMPANY_SIZE } from './schemas/job.schema';

const RESPONSIVE_DAYS = 7;
const INACTIVE_WARN_DAYS = 30;
const EXPIRED_WARN_DAYS = 90;

/** Raw columns aliased to the card row shape. */
export const CARD_COLS = Prisma.sql`
  j.id AS "id", j.role_title AS "roleTitle", j.employment_type AS "employmentType",
  j.work_mode AS "workMode", j.salary_min AS "salaryMin", j.salary_max AS "salaryMax",
  j.salary_currency AS "salaryCurrency", j.salary_period AS "salaryPeriod",
  j.urgency AS "urgency", j.status AS "status", j.posted_at AS "postedAt",
  j.deleted_at AS "deletedAt", j.hiring_contact_id AS "hiringContactId",
  hc.last_active_at AS "hcLastActiveAt",
  c.id AS "companyId", c.name AS "companyName", c.logo_media_id AS "companyLogoMediaId",
  c.tagline AS "companyTagline", c.industry_tags AS "companyIndustryTags"`;

export interface CardRow {
  id: string;
  roleTitle: string;
  employmentType: string;
  workMode: string;
  salaryMin: number | null;
  salaryMax: number | null;
  salaryCurrency: string;
  salaryPeriod: string;
  urgency: string;
  status: string;
  postedAt: Date | null;
  deletedAt: Date | null;
  hiringContactId: string;
  hcLastActiveAt: Date | null;
  companyId: string;
  companyName: string;
  companyLogoMediaId: string | null;
  companyTagline: string | null;
  companyIndustryTags: unknown;
}

interface PrefRow {
  role: string | null;
  location: string | null;
  salaryMin: number | null;
  salaryMax: number | null;
  skills: string[];
  workModes: string[];
  jobTypes: string[];
  markets: string[]; // Stage 8 — lit up (jsonb overlap on company industry_tags)
  companySize: string | null; // Stage 8 — lit up (bucket-overlap mapping)
  investmentStage: string | null; // Stage 8 — lit up (exact match)
  onlyRemote: boolean;
  onlyResponsive: boolean;
  // `experience` stays stored-only — jobs carry no experience requirement (arch §14.1).
}

@Injectable()
export class DiscoveryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly dispatcher: EventDispatcher,
    private readonly match: MatchFeedService,
  ) {}

  // ---- Feed (WS6.2) -------------------------------------------------------

  async list(viewerId: string, dto: ListJobsDto) {
    const [pref, resumeKeywords, viewerFlags, profile] = await Promise.all([
      this.loadPref(viewerId),
      this.loadResumeKeywords(viewerId),
      this.loadResumeState(viewerId),
      this.match.loadProfile(viewerId),
    ]);

    // Evidence = Work section ∪ résumé. The skill filter widens to cover both,
    // so a job matching a verified work skill is eligible even when that skill
    // never appears on the résumé.
    //
    // Expanded to alias spellings because this compares against authored
    // `job_skills_required` text: a seeker with "postgres" must still match a
    // job tagged "postgresql". Widening the IN-list is the DB-side equivalent
    // of canonicalising both sides in the scorer.
    const evidenceSkills = expandSkillVariants(
      dedupeLower([...resumeKeywords, ...(profile?.skills ?? []).map((s) => s.skill)]),
    );
    const where = this.feedWhere(viewerId, pref, evidenceSkills);

    // Work-driven ranking when the viewer has enough evidence to rank on.
    // Preferences still built `where`, so this only reorders — never widens.
    if (profile) {
      return this.rankedList(viewerId, dto, where, profile, pref, evidenceSkills, viewerFlags);
    }

    const cursor = this.decodeCursor(dto.cursor);
    const keyset = cursor
      ? Prisma.sql`AND (j.posted_at, j.id) < (${cursor.ts}::timestamptz, ${cursor.id}::uuid)`
      : Prisma.empty;

    const rows = await this.prisma.$queryRaw<CardRow[]>`
      SELECT ${CARD_COLS}
      FROM jobs j
      JOIN companies c ON c.id = j.company_id
      JOIN users hc ON hc.id = j.hiring_contact_id
      WHERE ${where}
        ${keyset}
      ORDER BY j.posted_at DESC, j.id DESC
      LIMIT ${dto.limit + 1}`;

    let nextCursor: string | undefined;
    if (rows.length > dto.limit) {
      const last = rows[dto.limit - 1];
      nextCursor = this.encodeCursor(last.postedAt, last.id);
      rows.length = dto.limit;
    }

    const items = await this.hydrateCards(viewerId, rows, resumeKeywords);
    const envelope = {
      viewer: {
        resumeUploaded: viewerFlags.uploaded,
        resumeStatus: viewerFlags.status,
        preferencesSet: !!pref,
        matchProfile: null,
      },
    };

    // No-match → recommendations (page 1 + zero rows + ≥1 dimension applied).
    if (items.length === 0 && !dto.cursor && this.hasAppliedDimension(pref, resumeKeywords)) {
      const recommendations = await this.recommendations(viewerId, resumeKeywords);
      return { items, nextCursor: undefined, recommendations, ...envelope };
    }
    return { items, nextCursor, ...envelope };
  }

  /**
   * Work-driven ordering over the SAME filtered candidate set. Pagination uses
   * an anchor+offset cursor because a score ordering has no stable keyset — the
   * anchor pins "now" so recency decay can't reshuffle rows between pages.
   */
  private async rankedList(
    viewerId: string,
    dto: ListJobsDto,
    where: Prisma.Sql,
    profile: NonNullable<Awaited<ReturnType<MatchFeedService['loadProfile']>>>,
    pref: PrefRow | null,
    resumeKeywords: string[],
    viewerFlags: { uploaded: boolean; status: string | null },
  ) {
    const cursor = this.match.decodeCursor(dto.cursor);
    const anchor = cursor?.anchor ?? new Date();
    const offset = cursor?.offset ?? 0;

    const pool = await this.match.candidatePool(viewerId, where, profile.hasVector);
    const ranked = await this.match.rank(pool, profile);

    const page = ranked.slice(offset, offset + dto.limit);
    const hasMore = ranked.length > offset + dto.limit;
    const nextCursor = hasMore ? this.match.encodeCursor(anchor, offset + dto.limit) : undefined;

    const envelope = {
      viewer: {
        resumeUploaded: viewerFlags.uploaded,
        resumeStatus: viewerFlags.status,
        preferencesSet: !!pref,
        // Lets the client explain WHY the order looks like this, and nudge
        // toward verification when the profile is thin.
        matchProfile: {
          skillCount: profile.skillCount,
          verifiedSkillCount: profile.verifiedSkillCount,
          semantic: profile.hasVector,
        },
      },
    };

    if (page.length === 0 && !dto.cursor && this.hasAppliedDimension(pref, resumeKeywords)) {
      // Combined-evidence ranking — same signals as the feed itself.
      const recommendations = await this.recommendationsFor(viewerId, profile, resumeKeywords);
      return { items: [], nextCursor: undefined, recommendations, ...envelope };
    }

    // Hydrate only the page — the pool was scored on cheap columns.
    const byId = new Map(page.map((p) => [p.jobId, p.breakdown]));
    const rows = await this.prisma.$queryRaw<CardRow[]>`
      SELECT ${CARD_COLS}
      FROM jobs j
      JOIN companies c ON c.id = j.company_id
      JOIN users hc ON hc.id = j.hiring_contact_id
      WHERE j.id = ANY(${page.map((p) => p.jobId)}::uuid[])`;
    // $queryRaw returns rows in arbitrary order — restore the ranked order.
    const ordered = page
      .map((p) => rows.find((r) => r.id === p.jobId))
      .filter((r): r is CardRow => !!r);

    const cards = await this.hydrateCards(viewerId, ordered, resumeKeywords);
    const items = cards.map((card) => {
      const b = byId.get(card.jobId)!;
      return {
        ...card,
        match: {
          score: round(b.score),
          // The card's "why": skills this viewer can evidence that the job asks
          // for, verified ones called out separately.
          matchedSkills: b.matchedSkills,
          matchedVerifiedSkills: b.matchedVerifiedSkills,
          family: b.jobFamily,
          breakdown: {
            semantic: round(b.semantic),
            lexical: round(b.lexical),
            recency: round(b.recency),
            signals: round(b.signals),
            familyFactor: round(b.familyFactor),
          },
        },
      };
    });

    return { items, nextCursor, ...envelope };
  }

  /**
   * `evidenceSkills` is the viewer's combined skill evidence — résumé keywords
   * UNION the Work-section profile (verified work skills, claimed skills,
   * profile skills). It was résumé-only, which meant a user whose proof lived in
   * their published work got no credit for it in the hard skill filter.
   */
  private feedWhere(viewerId: string, pref: PrefRow | null, evidenceSkills: string[]): Prisma.Sql {
    const parts: Prisma.Sql[] = [
      Prisma.sql`j.deleted_at IS NULL AND c.deleted_at IS NULL AND j.status = 'active'`,
      Prisma.sql`AND NOT EXISTS (SELECT 1 FROM job_hides h WHERE h.job_id = j.id AND h.user_id = ${viewerId}::uuid)`,
    ];
    if (pref) {
      // Strict toggles (win conflicts with soft dimensions).
      if (pref.onlyRemote) parts.push(Prisma.sql`AND j.work_mode = 'remote'`);
      if (pref.onlyResponsive) {
        parts.push(
          Prisma.sql`AND j.hiring_contact_id IN (SELECT id FROM users WHERE last_active_at >= now() - ${`${RESPONSIVE_DAYS} days`}::interval)`,
        );
      }
      // Soft dimensions — ANDed, lenient within each.
      if (pref.role) {
        // Token match, NOT whole-phrase. `role_title ILIKE '%Backend Developer%'`
        // matched nothing for a user who typed "Backend Developer" while every
        // posting said "Backend Engineer" — one word of vocabulary drift emptied
        // the entire feed. Matching on any significant token bridges
        // developer/engineer while still keeping the filter targeted; ranking
        // then decides the order.
        const tokens = roleTokens(pref.role);
        if (tokens.length > 0) {
          parts.push(
            Prisma.sql`AND EXISTS (
              SELECT 1 FROM unnest(${tokens}::text[]) t
              WHERE j.role_title ILIKE '%' || t || '%'
            )`,
          );
        }
      }
      if (pref.location) {
        parts.push(
          Prisma.sql`AND (j.work_mode = 'remote' OR EXISTS (SELECT 1 FROM job_locations l WHERE l.job_id = j.id AND l.location ILIKE ${'%' + pref.location + '%'}))`,
        );
      }
      if (pref.salaryMin != null || pref.salaryMax != null) {
        const min = pref.salaryMin ?? 0;
        const max = pref.salaryMax ?? 2147483647;
        parts.push(
          Prisma.sql`AND ((j.salary_min IS NULL AND j.salary_max IS NULL) OR (COALESCE(j.salary_max, 2147483647) >= ${min} AND COALESCE(j.salary_min, 0) <= ${max}))`,
        );
      }
      const skillFilter = expandSkillVariants(
        dedupeLower([...(pref.skills ?? []), ...evidenceSkills]),
      );
      if (skillFilter.length > 0) {
        parts.push(
          Prisma.sql`AND EXISTS (SELECT 1 FROM job_skills_required s WHERE s.job_id = j.id AND s.skill = ANY(${skillFilter}))`,
        );
      }
      if (pref.workModes.length > 0 && !pref.onlyRemote) {
        parts.push(Prisma.sql`AND j.work_mode::text = ANY(${pref.workModes})`);
      }
      if (pref.jobTypes.length > 0) {
        parts.push(Prisma.sql`AND j.employment_type::text = ANY(${pref.jobTypes})`);
      }
      // Stage 8 (WS5.3): the three stored-only dimensions now filter against the
      // real company columns (join `companies c` already present).
      if (pref.investmentStage) {
        parts.push(Prisma.sql`AND c.investment_stage::text = ${pref.investmentStage}`);
      }
      const lowerMarkets = dedupeLower(pref.markets ?? []);
      if (lowerMarkets.length > 0) {
        parts.push(Prisma.sql`AND c.industry_tags ?| ${lowerMarkets}::text[]`);
      }
      if (pref.companySize) {
        const buckets = PREF_TO_COMPANY_SIZE[pref.companySize] ?? [];
        if (buckets.length > 0) {
          parts.push(Prisma.sql`AND c.size::text = ANY(${buckets})`);
        }
      }
    } else if (evidenceSkills.length > 0) {
      // No preferences row: the viewer's combined evidence (work ∪ résumé) acts
      // as an implicit skills preference.
      parts.push(
        Prisma.sql`AND EXISTS (SELECT 1 FROM job_skills_required s WHERE s.job_id = j.id AND s.skill = ANY(${evidenceSkills}))`,
      );
    }
    return Prisma.join(parts, ' ');
  }

  private hasAppliedDimension(pref: PrefRow | null, resumeKeywords: string[]): boolean {
    if (resumeKeywords.length > 0) return true;
    if (!pref) return false;
    return !!(
      pref.role ||
      pref.location ||
      pref.salaryMin != null ||
      pref.salaryMax != null ||
      (pref.skills?.length ?? 0) > 0 ||
      pref.workModes.length > 0 ||
      pref.jobTypes.length > 0 ||
      (pref.markets?.length ?? 0) > 0 ||
      pref.companySize ||
      pref.investmentStage ||
      pref.onlyRemote ||
      pref.onlyResponsive
    );
  }

  /**
   * No-match fallback. When the viewer has a match profile this ranks on the
   * SAME combined evidence the main feed uses (verified work skills ∪ résumé ∪
   * claims, plus semantic similarity and discipline fit) — it previously
   * counted résumé-keyword overlap alone, so a user whose proof lived in their
   * published work saw suggestions that ignored it entirely. Preferences are
   * deliberately NOT applied here: this fires precisely because they matched
   * nothing.
   */
  private async recommendationsFor(
    viewerId: string,
    profile: NonNullable<Awaited<ReturnType<MatchFeedService['loadProfile']>>>,
    evidenceSkills: string[],
  ) {
    const openWhere = Prisma.sql`j.deleted_at IS NULL AND c.deleted_at IS NULL AND j.status = 'active'
      AND NOT EXISTS (SELECT 1 FROM job_hides h WHERE h.job_id = j.id AND h.user_id = ${viewerId}::uuid)`;

    const pool = await this.match.candidatePool(viewerId, openWhere, profile.hasVector);
    const ranked = (await this.match.rank(pool, profile)).slice(0, 10);
    if (ranked.length === 0) return [];

    const rows = await this.prisma.$queryRaw<CardRow[]>`
      SELECT ${CARD_COLS}
      FROM jobs j
      JOIN companies c ON c.id = j.company_id
      JOIN users hc ON hc.id = j.hiring_contact_id
      WHERE j.id = ANY(${ranked.map((r) => r.jobId)}::uuid[])`;
    const ordered = ranked
      .map((r) => rows.find((row) => row.id === r.jobId))
      .filter((r): r is CardRow => !!r);

    const byId = new Map(ranked.map((r) => [r.jobId, r.breakdown]));
    const cards = await this.hydrateCards(viewerId, ordered, evidenceSkills);
    return cards.map((card) => {
      const b = byId.get(card.jobId)!;
      return {
        ...card,
        match: {
          score: round(b.score),
          matchedSkills: b.matchedSkills,
          matchedVerifiedSkills: b.matchedVerifiedSkills,
          family: b.jobFamily,
        },
      };
    });
  }

  /** Keyword-overlap fallback for viewers with no match profile yet. */
  private async recommendations(viewerId: string, resumeKeywords: string[]) {
    // No sentinel array: an empty keyword set means every job overlaps zero, so
    // ranking degrades cleanly to recency. (A one-element sentinel tripped
    // Postgres' UTF8 array binding, so build the overlap expression conditionally.)
    const overlap =
      resumeKeywords.length > 0
        ? Prisma.sql`(SELECT count(*) FROM job_skills_required s WHERE s.job_id = j.id AND s.skill = ANY(${resumeKeywords}))`
        : Prisma.sql`0`;
    const rows = await this.prisma.$queryRaw<CardRow[]>`
      SELECT ${CARD_COLS},
        ${overlap} AS "kwOverlap"
      FROM jobs j
      JOIN companies c ON c.id = j.company_id
      JOIN users hc ON hc.id = j.hiring_contact_id
      WHERE j.deleted_at IS NULL AND c.deleted_at IS NULL AND j.status = 'active'
        AND NOT EXISTS (SELECT 1 FROM job_hides h WHERE h.job_id = j.id AND h.user_id = ${viewerId}::uuid)
      ORDER BY "kwOverlap" DESC, j.posted_at DESC, j.id DESC
      LIMIT 10`;
    return this.hydrateCards(viewerId, rows, resumeKeywords);
  }

  // ---- Saved list (WS5.3) -------------------------------------------------

  async savedList(viewerId: string, dto: ListJobsDto) {
    const cursor = this.decodeCursor(dto.cursor);
    const keyset = cursor
      ? Prisma.sql`AND (sv.created_at, j.id) < (${cursor.ts}::timestamptz, ${cursor.id}::uuid)`
      : Prisma.empty;
    const resumeKeywords = await this.loadResumeKeywords(viewerId);

    const rows = await this.prisma.$queryRaw<(CardRow & { savedAt: Date })[]>`
      SELECT ${CARD_COLS}, sv.created_at AS "savedAt"
      FROM job_saves sv
      JOIN jobs j ON j.id = sv.job_id
      JOIN companies c ON c.id = j.company_id
      JOIN users hc ON hc.id = j.hiring_contact_id
      WHERE sv.user_id = ${viewerId}::uuid
        AND j.deleted_at IS NULL AND c.deleted_at IS NULL
        AND j.status IN ('active','closed','paused')
        ${keyset}
      ORDER BY sv.created_at DESC, j.id DESC
      LIMIT ${dto.limit + 1}`;

    let nextCursor: string | undefined;
    if (rows.length > dto.limit) {
      nextCursor = this.encodeCursor(rows[dto.limit - 1].savedAt, rows[dto.limit - 1].id);
      rows.length = dto.limit;
    }
    const items = await this.hydrateCards(viewerId, rows, resumeKeywords);
    return { items, nextCursor };
  }

  // ---- Detail (WS6.3) -----------------------------------------------------

  async getDetail(viewerId: string, jobId: string) {
    const row = await this.loadVisibleJob(jobId);
    const [
      skills,
      locations,
      resumeKeywords,
      resumeState,
      viewerState,
      screening,
      logoUrl,
      hiringContact,
    ] = await Promise.all([
      this.prisma.jobSkillRequired.findMany({ where: { jobId }, select: { skill: true } }),
      this.prisma.jobLocation.findMany({ where: { jobId }, select: { location: true } }),
      this.loadResumeKeywords(viewerId),
      this.loadResumeState(viewerId),
      this.viewerJobState(viewerId, jobId),
      this.screeningStarted([jobId]),
      this.logoUrl(row.companyLogoMediaId),
      this.hiringContactCard(row.hiringContactId),
    ]);

    const jobSkills = skills.map((s) => s.skill);
    const matchedKeywords = jobSkills.filter((s) => resumeKeywords.includes(s));
    const now = Date.now();

    return {
      jobId: row.id,
      roleTitle: row.roleTitle,
      employmentType: row.employmentType,
      workMode: row.workMode,
      salary: this.salary(row),
      salaryCurrency: row.salaryCurrency,
      salaryPeriod: row.salaryPeriod,
      description: (row as any).description ?? null,
      visaSponsorship: (row as any).visaSponsorship ?? false,
      urgency: row.urgency,
      status: row.status,
      postedAt: row.postedAt,
      skills: jobSkills,
      locations: locations.map((l) => l.location),
      company: {
        id: row.companyId,
        name: row.companyName,
        logoUrl,
        tagline: row.companyTagline,
        industryTags: (row.companyIndustryTags as string[]) ?? [],
      },
      signals: {
        recruiterActive: this.isRecentlyActive(row.hcLastActiveAt, RESPONSIVE_DAYS),
        hiringUrgently: row.urgency === 'hiring_urgently',
        screeningStarted: screening.has(jobId),
      },
      warnings: {
        recruiterInactive: !this.isRecentlyActive(row.hcLastActiveAt, INACTIVE_WARN_DAYS),
        expired: !!row.postedAt && now - row.postedAt.getTime() > EXPIRED_WARN_DAYS * 86400_000,
      },
      viewer: {
        isSaved: viewerState.isSaved,
        isHidden: viewerState.isHidden,
        hasApplied: viewerState.hasApplied,
        applicationStatus: viewerState.applicationStatus,
        resumeUploaded: resumeState.uploaded,
        matchedKeywords,
      },
      hiringContact,
    };
  }

  // ---- Save toggle (WS5.2) ------------------------------------------------

  async toggleSave(viewerId: string, jobId: string) {
    await this.loadVisibleJob(jobId); // active or closed, company live
    const existing = await this.prisma.jobSave.findUnique({
      where: { jobId_userId: { jobId, userId: viewerId } },
    });
    if (existing) {
      // deleteMany: a racing unsave already removed it → still "not saved", no 500.
      await this.prisma.jobSave.deleteMany({ where: { jobId, userId: viewerId } });
      return { saved: false };
    }
    const added = await this.prisma.jobSave.createMany({
      data: [{ jobId, userId: viewerId }],
      skipDuplicates: true, // double-tap race → already saved, no second event
    });
    if (added.count > 0)
      await this.dispatcher.emit(createDomainEvent('job.saved', 'job', jobId, viewerId, { jobId }));
    return { saved: true };
  }

  // ---- Hide toggle (WS5.4) ------------------------------------------------

  async toggleHide(viewerId: string, jobId: string) {
    await this.loadVisibleJob(jobId);
    const existing = await this.prisma.jobHide.findUnique({
      where: { jobId_userId: { jobId, userId: viewerId } },
    });
    if (existing) {
      await this.prisma.jobHide.delete({ where: { jobId_userId: { jobId, userId: viewerId } } });
      return { hidden: false };
    }
    try {
      await this.prisma.jobHide.create({ data: { jobId, userId: viewerId } });
    } catch (err) {
      if (!this.isUnique(err)) throw err;
    }
    return { hidden: true };
  }

  // ---- Report (WS3.3) -----------------------------------------------------

  async report(viewerId: string, jobId: string, dto: ReportJobDto) {
    await this.loadVisibleJob(jobId);
    const { created } = await fileReport(this.prisma, {
      reporterId: viewerId,
      entityType: 'job',
      entityId: jobId,
      communityId: null,
      reason: dto.reason,
      detail: dto.detail,
    });
    if (created) {
      await this.dispatcher.emit(
        createDomainEvent('job.reported', 'job', jobId, viewerId, {
          jobId,
          reason: dto.reason,
        }),
      );
    }
    return { success: true, ...(created ? {} : { warning: 'Already reported' }) };
  }

  // ---- Card hydration (WS6.4) --------------------------------------------

  /**
   * Shared card builder for feed / recommendations / saved / applied. Batches
   * every per-card lookup (locations, skills, viewer saves/applications,
   * screening-started, logo URLs) into set queries, then assembles in JS.
   */
  async hydrateCards(
    viewerId: string,
    rows: (CardRow & { removed?: boolean })[],
    resumeKeywords: string[],
  ) {
    if (rows.length === 0) return [];
    const jobIds = rows.map((r) => r.id);

    const [locations, skills, saves, applications, screening, logos] = await Promise.all([
      this.prisma.jobLocation.findMany({
        where: { jobId: { in: jobIds } },
        select: { jobId: true, location: true },
      }),
      this.prisma.jobSkillRequired.findMany({
        where: { jobId: { in: jobIds } },
        select: { jobId: true, skill: true },
      }),
      this.prisma.jobSave.findMany({
        where: { jobId: { in: jobIds }, userId: viewerId },
        select: { jobId: true },
      }),
      this.prisma.jobApplication.findMany({
        where: { jobId: { in: jobIds }, applicantId: viewerId },
        select: { jobId: true },
      }),
      this.screeningStarted(jobIds),
      this.logoUrls(rows.map((r) => r.companyLogoMediaId)),
    ]);

    const locByJob = groupBy(locations, 'jobId', 'location');
    const skillsByJob = groupBy(skills, 'jobId', 'skill');
    const savedSet = new Set(saves.map((s) => s.jobId));
    const appliedSet = new Set(applications.map((a) => a.jobId));

    return rows.map((r) => {
      const jobSkills = skillsByJob.get(r.id) ?? [];
      const matchedKeywords = jobSkills.filter((s) => resumeKeywords.includes(s));
      return {
        jobId: r.id,
        roleTitle: r.roleTitle,
        company: {
          id: r.companyId,
          name: r.companyName,
          logoUrl: r.companyLogoMediaId ? (logos.get(r.companyLogoMediaId) ?? null) : null,
          tagline: r.companyTagline,
          industryTags: (r.companyIndustryTags as string[]) ?? [],
        },
        workMode: r.workMode,
        employmentType: r.employmentType,
        locations: locByJob.get(r.id) ?? [],
        salary: this.salary(r),
        salaryCurrency: r.salaryCurrency,
        salaryPeriod: r.salaryPeriod,
        urgency: r.urgency,
        postedAt: r.postedAt,
        status: r.status,
        removed: r.removed ?? false,
        signals: {
          recruiterActive: this.isRecentlyActive(r.hcLastActiveAt, RESPONSIVE_DAYS),
          hiringUrgently: r.urgency === 'hiring_urgently',
          screeningStarted: screening.has(r.id),
        },
        viewer: {
          isSaved: savedSet.has(r.id),
          hasApplied: appliedSet.has(r.id),
          matchedKeywords,
        },
      };
    });
  }

  // ---- Shared helpers -----------------------------------------------------

  /** Load a job visible in detail (active OR closed, company live), else 404. */
  private async loadVisibleJob(
    jobId: string,
  ): Promise<CardRow & { description: string | null; visaSponsorship: boolean }> {
    const [row] = await this.prisma.$queryRaw<
      (CardRow & { description: string | null; visaSponsorship: boolean })[]
    >`
      SELECT ${CARD_COLS}, j.description AS "description", j.visa_sponsorship AS "visaSponsorship"
      FROM jobs j
      JOIN companies c ON c.id = j.company_id
      JOIN users hc ON hc.id = j.hiring_contact_id
      WHERE j.id = ${jobId}::uuid
        AND j.deleted_at IS NULL AND c.deleted_at IS NULL
        AND j.status IN ('active','closed','paused')`;
    if (!row) throw new NotFoundException('Job not found');
    return row;
  }

  private async viewerJobState(viewerId: string, jobId: string) {
    const [save, hide, application] = await Promise.all([
      this.prisma.jobSave.findUnique({ where: { jobId_userId: { jobId, userId: viewerId } } }),
      this.prisma.jobHide.findUnique({ where: { jobId_userId: { jobId, userId: viewerId } } }),
      this.prisma.jobApplication.findUnique({
        where: { jobId_applicantId: { jobId, applicantId: viewerId } },
        select: { status: true },
      }),
    ]);
    return {
      isSaved: !!save,
      isHidden: !!hide,
      hasApplied: !!application,
      applicationStatus: application?.status ?? null,
    };
  }

  private async screeningStarted(jobIds: string[]): Promise<Set<string>> {
    if (jobIds.length === 0) return new Set();
    const rows = await this.prisma.jobApplication.findMany({
      where: { jobId: { in: jobIds }, status: { not: 'applied' } },
      select: { jobId: true },
      distinct: ['jobId'],
    });
    return new Set(rows.map((r) => r.jobId));
  }

  private async hiringContactCard(userId: string) {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, deletedAt: null },
      select: { id: true, firstName: true, lastName: true, avatarUrl: true, headline: true },
    });
    if (!user) return null;
    const name = [user.firstName, user.lastName].filter(Boolean).join(' ').trim() || null;
    return { userId: user.id, name, avatarUrl: user.avatarUrl, headline: user.headline };
  }

  private async logoUrl(mediaId: string | null): Promise<string | null> {
    if (!mediaId) return null;
    return (await this.logoUrls([mediaId])).get(mediaId) ?? null;
  }

  private async logoUrls(mediaIds: (string | null)[]): Promise<Map<string, string>> {
    const ids = [...new Set(mediaIds.filter((m): m is string => !!m))];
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

  private salary(row: { salaryMin: number | null; salaryMax: number | null }) {
    if (row.salaryMin == null && row.salaryMax == null) return null; // not disclosed
    return { min: row.salaryMin, max: row.salaryMax };
  }

  private isRecentlyActive(lastActiveAt: Date | null, days: number): boolean {
    if (!lastActiveAt) return false;
    return Date.now() - lastActiveAt.getTime() <= days * 86400_000;
  }

  private async loadPref(userId: string): Promise<PrefRow | null> {
    const row = await this.prisma.jobPreference.findUnique({ where: { userId } });
    if (!row) return null;
    return {
      role: row.role,
      location: row.location,
      salaryMin: row.salaryMin,
      salaryMax: row.salaryMax,
      skills: (row.skills as string[]) ?? [],
      workModes: (row.workModes as string[]) ?? [],
      jobTypes: (row.jobTypes as string[]) ?? [],
      markets: (row.markets as string[]) ?? [],
      companySize: row.companySize,
      investmentStage: row.investmentStage,
      onlyRemote: row.onlyRemote,
      onlyResponsive: row.onlyResponsive,
    };
  }

  private async loadResumeKeywords(userId: string): Promise<string[]> {
    const row = await this.prisma.candidateResume.findUnique({
      where: { userId },
      select: { keywords: true },
    });
    return ((row?.keywords as string[]) ?? []).map((k) => k.toLowerCase());
  }

  private async loadResumeState(userId: string) {
    const row = await this.prisma.candidateResume.findUnique({
      where: { userId },
      select: { status: true },
    });
    return { uploaded: !!row, status: row?.status ?? null };
  }

  private isUnique(err: unknown): boolean {
    return err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002';
  }

  private encodeCursor(ts: Date | null, id: string): string {
    return Buffer.from(`${(ts ?? new Date(0)).toISOString()}|${id}`).toString('base64url');
  }

  private decodeCursor(raw: string | undefined): { ts: string; id: string } | null {
    if (!raw) return null;
    const decoded = Buffer.from(raw, 'base64url').toString('utf8');
    const sep = decoded.lastIndexOf('|');
    if (sep === -1) throw new BadRequestException('Invalid cursor');
    const ts = decoded.slice(0, sep);
    const id = decoded.slice(sep + 1);
    if (!ts || !id) throw new BadRequestException('Invalid cursor');
    return { ts, id };
  }
}

function groupBy<T, K extends keyof T>(
  rows: T[],
  key: K,
  valueKey: keyof T,
): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const r of rows) {
    const k = r[key] as unknown as string;
    const list = out.get(k) ?? [];
    list.push(r[valueKey] as unknown as string);
    out.set(k, list);
  }
  return out;
}

/**
 * Seniority and filler words carry no discipline signal, so matching on them
 * would let "Senior Backend Developer" match every "Senior …" posting.
 */
const ROLE_STOPWORDS = new Set([
  'senior',
  'junior',
  'lead',
  'staff',
  'principal',
  'head',
  'chief',
  'associate',
  'assistant',
  'intern',
  'trainee',
  'i',
  'ii',
  'iii',
  'sr',
  'jr',
  'the',
  'of',
  'and',
  'at',
]);

/**
 * Significant tokens from a preference role title. Falls back to the whole
 * trimmed string when stripping leaves nothing (e.g. role = "Lead"), so the
 * filter never silently widens to "everything".
 */
export function roleTokens(role: string): string[] {
  const all = role
    .toLowerCase()
    .split(/[^a-z0-9+#.]+/)
    .map((t) => t.trim())
    .filter((t) => t.length > 1);
  const significant = all.filter((t) => !ROLE_STOPWORDS.has(t));
  const tokens = significant.length > 0 ? significant : all;
  return [...new Set(tokens)];
}

function dedupeLower(values: string[]): string[] {
  return [...new Set(values.map((v) => v.trim().toLowerCase()).filter((v) => v.length > 0))];
}

/** Match scores are explanatory, not analytic — 3dp keeps the payload honest. */
function round(n: number): number {
  return Math.round(n * 1000) / 1000;
}
