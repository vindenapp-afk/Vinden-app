import { BadRequestException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../lib/db/prisma.service';
import { HatchConfigService } from '../../lib/config/config.service';
import { Family } from '../../lib/matching/skill-families';
import { MatchBreakdown, scoreJob, WeightedSkill } from '../../lib/matching/match-scoring';
import { toVectorLiteral } from './match-index.service';

/**
 * Work-driven ranking for the seeker feed.
 *
 * The viewer's job_preferences remain HARD filters — this service never widens
 * the candidate set, it only decides the order within it. That keeps an
 * explicit "remote internships only" request honest while letting evidence
 * (verified work skills, then résumé, then claims) choose what surfaces first.
 *
 * Two-stage retrieve-then-rerank:
 *   1. SQL applies every hard predicate and pre-ranks by cosine when the viewer
 *      has a vector (recency otherwise), capped at MATCH_POOL_SIZE.
 *   2. JS re-ranks that pool on the full blend — semantic + weighted lexical
 *      overlap + recency + signals, multiplied by the discipline-fit factor.
 *
 * The pool is a recall cap, not a page: it is deliberately much larger than a
 * page so stage 2 has room to reorder. Pagination rides an anchor+offset cursor
 * (the WorkFeedService `recommended` precedent) because score ordering has no
 * stable keyset.
 */

export interface MatchCandidateRow {
  id: string;
  roleTitle: string;
  postedAt: Date | null;
  urgency: string;
  hcLastActiveAt: Date | null;
  cosine: number | null;
}

export interface MatchedJob {
  jobId: string;
  breakdown: MatchBreakdown;
}

/** A viewer with fewer than this many weighted skills has no usable profile. */
export const MIN_PROFILE_SKILLS = 3;

/** Recruiter counts as "active" within this window — same as DiscoveryService. */
const RESPONSIVE_DAYS = 7;

export interface SeekerProfile {
  skills: WeightedSkill[];
  families: Map<Family, number>;
  embedding: number[] | null;
  hasVector: boolean;
  verifiedSkillCount: number;
  skillCount: number;
}

@Injectable()
export class MatchFeedService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: HatchConfigService,
  ) {}

  /**
   * Load the stored profile. Returns null when the viewer has too little
   * evidence to rank on — the caller then falls back to recency, rather than
   * ordering everyone by a profile built from two stray tags.
   */
  async loadProfile(userId: string): Promise<SeekerProfile | null> {
    const row = await this.prisma.seekerMatchProfile.findUnique({
      where: { userId },
      select: {
        skills: true,
        families: true,
        skillCount: true,
        verifiedSkillCount: true,
        model: true,
      },
    });
    if (!row) return null;

    const skills = (row.skills as unknown as WeightedSkill[]) ?? [];
    if (skills.length < MIN_PROFILE_SKILLS) return null;

    const families = new Map<Family, number>(
      Object.entries((row.families as Record<string, number>) ?? {}) as [Family, number][],
    );

    return {
      skills,
      families,
      // The vector never leaves Postgres — cosine is computed in SQL (below) to
      // avoid shipping 1024 floats per candidate over the wire.
      embedding: null,
      hasVector: !!row.model,
      verifiedSkillCount: row.verifiedSkillCount,
      skillCount: row.skillCount,
    };
  }

  /**
   * Fetch the candidate pool for a viewer, pre-ranked. `where` is the caller's
   * fully-built predicate (preferences + hides + status), reused verbatim so
   * this service can never widen it.
   */
  async candidatePool(
    viewerId: string,
    where: Prisma.Sql,
    hasVector: boolean,
  ): Promise<MatchCandidateRow[]> {
    const poolSize = this.config.get('MATCH_POOL_SIZE');

    // The seeker vector is inlined by pgvector's `<=>` (cosine distance).
    // Sub-selecting it keeps the whole thing one round trip.
    const cosineExpr = hasVector
      ? Prisma.sql`(
          SELECT 1 - (je.embedding <=> smp.embedding)
          FROM job_embeddings je, seeker_match_profiles smp
          WHERE je.job_id = j.id
            AND smp.user_id = ${viewerId}::uuid
            AND je.embedding IS NOT NULL
            AND smp.embedding IS NOT NULL
        )`
      : Prisma.sql`NULL::float8`;

    // Pre-rank by similarity so the pool cap bites on the least-similar rows.
    // NULLS LAST keeps un-embedded jobs eligible — stage 2 still scores them on
    // lexical overlap, so a brand-new job is never invisible while it waits for
    // its vector.
    const order = hasVector
      ? Prisma.sql`ORDER BY "cosine" DESC NULLS LAST, j.posted_at DESC, j.id DESC`
      : Prisma.sql`ORDER BY j.posted_at DESC, j.id DESC`;

    return this.prisma.$queryRaw<MatchCandidateRow[]>`
      SELECT j.id                 AS "id",
             j.role_title         AS "roleTitle",
             j.posted_at          AS "postedAt",
             j.urgency::text      AS "urgency",
             hc.last_active_at    AS "hcLastActiveAt",
             ${cosineExpr}        AS "cosine"
      FROM jobs j
      JOIN companies c ON c.id = j.company_id
      JOIN users hc ON hc.id = j.hiring_contact_id
      WHERE ${where}
      ${order}
      LIMIT ${poolSize}`;
  }

  /** Required skills for a pool of jobs, batched (never N+1). */
  private async skillsFor(jobIds: string[]): Promise<Map<string, string[]>> {
    const out = new Map<string, string[]>();
    if (jobIds.length === 0) return out;
    const rows = await this.prisma.jobSkillRequired.findMany({
      where: { jobId: { in: jobIds } },
      select: { jobId: true, skill: true },
    });
    for (const r of rows) {
      const list = out.get(r.jobId) ?? [];
      list.push(r.skill);
      out.set(r.jobId, list);
    }
    return out;
  }

  /**
   * Score and order a pool. Returns the full ranked list; the caller slices the
   * requested page out of it.
   */
  async rank(pool: MatchCandidateRow[], profile: SeekerProfile): Promise<MatchedJob[]> {
    const skillsByJob = await this.skillsFor(pool.map((r) => r.id));
    const now = new Date();

    return pool
      .map((row) => ({
        jobId: row.id,
        breakdown: scoreJob(
          {
            roleTitle: row.roleTitle,
            requiredSkills: skillsByJob.get(row.id) ?? [],
            postedAt: row.postedAt,
            urgency: row.urgency,
            recruiterActive: isRecentlyActive(row.hcLastActiveAt, RESPONSIVE_DAYS),
            cosine: row.cosine,
          },
          { skills: profile.skills, families: profile.families },
          now,
        ),
      }))
      .sort(
        (a, b) =>
          b.breakdown.score - a.breakdown.score ||
          // Deterministic tiebreak so pagination can't duplicate or drop rows.
          (a.jobId < b.jobId ? 1 : -1),
      );
  }

  // ---- Cursor (anchor + offset; score order has no stable keyset) ----------

  encodeCursor(anchor: Date, offset: number): string {
    return Buffer.from(`${anchor.toISOString()}|${offset}`).toString('base64url');
  }

  decodeCursor(raw: string | undefined): { anchor: Date; offset: number } | null {
    if (!raw) return null;
    const decoded = Buffer.from(raw, 'base64url').toString('utf8');
    const sep = decoded.lastIndexOf('|');
    if (sep === -1) throw new BadRequestException('Invalid cursor');
    const anchor = new Date(decoded.slice(0, sep));
    const offset = Number(decoded.slice(sep + 1));
    if (Number.isNaN(anchor.getTime()) || !Number.isFinite(offset) || offset < 0) {
      throw new BadRequestException('Invalid cursor');
    }
    return { anchor, offset };
  }
}

function isRecentlyActive(lastActiveAt: Date | null, days: number): boolean {
  if (!lastActiveAt) return false;
  return Date.now() - lastActiveAt.getTime() <= days * 86_400_000;
}

export { toVectorLiteral };
