import { PrismaService } from '../db/prisma.service';
import { VERIFIED_THRESHOLD } from '../verification/constants';

/**
 * Stage 9 (WS7.4) — shared work-card metadata hydration. Kept in `lib/` (the
 * `lib/events/event-card.helper.ts` precedent) so the home feed (`FeedService`)
 * and the ranked works feed (`WorkFeedService`) hydrate work cards from ONE
 * copy without a cross-module import.
 *
 * Batch-loads (never N+1) the authored skills/intents and the viewer's own
 * vouched skills for a page of work post ids. The two denorm counters
 * (`vouchCount`/`viewCount`) come from the caller's `portfolios` row, so the
 * assembled `workMeta` object is built caller-side by merging these parts with
 * those counts (see `buildWorkMeta`).
 */

export interface WorkIntentCard {
  intentType: string;
  detail: string | null;
  status: string;
}

export interface WorkMetaParts {
  skills: string[];
  intents: WorkIntentCard[];
  myVouchedSkills: string[];
  /**
   * Vinden V1 (WS5): compact verification chip, non-null ONLY when the report
   * is completed AND at/above VERIFIED_THRESHOLD (§0-16) — a weak attempt
   * renders identically to no report at all on public surfaces.
   */
  verification: { confidence: number; workScore: number } | null;
}

export interface WorkMeta extends WorkMetaParts {
  vouchCount: number;
  viewCount: number;
}

/** Empty parts for a work with no skills/intents/viewer-vouches. */
export function emptyWorkMetaParts(): WorkMetaParts {
  return { skills: [], intents: [], myVouchedSkills: [], verification: null };
}

/**
 * Loads skills, intents, and the viewer's vouched-skills for each of `postIds`.
 * Returns a map keyed by post id; ids with no rows map to empty arrays.
 */
export async function loadWorkMetaParts(
  prisma: PrismaService,
  viewerId: string,
  postIds: string[],
): Promise<Record<string, WorkMetaParts>> {
  const out: Record<string, WorkMetaParts> = {};
  for (const id of postIds) out[id] = emptyWorkMetaParts();
  if (postIds.length === 0) return out;

  const [skills, intents, myVouches, verifications] = await Promise.all([
    prisma.workSkill.findMany({
      where: { postId: { in: postIds } },
      select: { postId: true, skill: true },
      orderBy: { skill: 'asc' },
    }),
    prisma.workIntent.findMany({
      where: { postId: { in: postIds } },
      select: { postId: true, intentType: true, detail: true, status: true },
      orderBy: { createdAt: 'asc' },
    }),
    prisma.workVouch.findMany({
      where: { postId: { in: postIds }, voucherId: viewerId },
      select: { postId: true, skill: true },
    }),
    // Vinden V1: verified-only left join (WS5).
    prisma.workVerification.findMany({
      where: {
        postId: { in: postIds },
        status: 'completed',
        confidence: { gte: VERIFIED_THRESHOLD },
      },
      select: { postId: true, confidence: true, workScore: true },
    }),
  ]);

  for (const s of skills) out[s.postId].skills.push(s.skill);
  for (const i of intents) {
    out[i.postId].intents.push({
      intentType: i.intentType,
      detail: i.detail,
      status: i.status,
    });
  }
  for (const v of myVouches) out[v.postId].myVouchedSkills.push(v.skill);
  for (const wv of verifications) {
    out[wv.postId].verification = {
      confidence: wv.confidence ?? 0,
      workScore: wv.workScore ?? 0,
    };
  }
  return out;
}

/** Merge batch-loaded parts with the portfolio denorm counters into a card's workMeta. */
export function buildWorkMeta(
  parts: WorkMetaParts,
  vouchCount: number,
  viewCount: number,
): WorkMeta {
  return { ...parts, vouchCount, viewCount };
}
