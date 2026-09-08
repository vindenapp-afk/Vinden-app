/**
 * Stage 9 (WS7.1) — pure, deterministic work-feed scorer. Mirrors the ATS
 * scorer precedent (`src/lib/ats/scoring.ts`): isolated weights, golden-fixture
 * unit tests, no I/O. The `recommended` sort ranks a bounded 500-row pool in TS
 * with this function; a SQL score would be untestable-in-unit and duplicate the
 * formula.
 *
 * `WORK_FEED_WEIGHTS` is the V1 blend collapsed onto the signals V1 actually has
 * (no CTR/dwell aggregates yet — views + link-clicks merge into one `engagement`
 * component; flagged Appendix C #14). Weights sum to 1.0.
 */
export const WORK_FEED_WEIGHTS = {
  vouch: 0.3,
  comment: 0.15,
  engagement: 0.2, // views + clicks merged
  recency: 0.15,
  affinity: 0.1,
  skillMatch: 0.1,
} as const;

export type WorkFeedWeights = typeof WORK_FEED_WEIGHTS;

export interface WorkScoreInput {
  vouchCount: number;
  commentCount: number;
  viewCount: number;
  linkClicks: number;
  createdAt: Date;
  anchor: Date; // recency measured against the cursor-carried t0
  isConnection: boolean;
  sharedCommunity: boolean;
  skillOverlap: number; // |viewer.skills ∩ work.skills|
}

// Saturation caps: beyond these, extra engagement barely moves the component.
const VOUCH_CAP = 50;
const COMMENT_CAP = 100;
const ENGAGEMENT_CAP = 500; // views + clicks
const SKILL_OVERLAP_CAP = 3;
const RECENCY_HALFLIFE_HOURS = 72;

/** ln-saturated 0..1: 0 at n=0, →1 as n→cap. Clamped so n>cap never exceeds 1. */
function lnSaturate(n: number, cap: number): number {
  if (n <= 0) return 0;
  const v = Math.log1p(n) / Math.log1p(cap);
  return v > 1 ? 1 : v;
}

/** Individual component scores (each normalized 0..1), exposed for testing. */
export function scoreComponents(i: WorkScoreInput): Record<keyof WorkFeedWeights, number> {
  const ageHours = Math.max(0, (i.anchor.getTime() - i.createdAt.getTime()) / 3_600_000);
  return {
    vouch: lnSaturate(i.vouchCount, VOUCH_CAP),
    comment: lnSaturate(i.commentCount, COMMENT_CAP),
    engagement: lnSaturate(i.viewCount + i.linkClicks, ENGAGEMENT_CAP),
    recency: Math.exp(-ageHours / RECENCY_HALFLIFE_HOURS),
    affinity: (i.isConnection ? 0.6 : 0) + (i.sharedCommunity ? 0.4 : 0),
    skillMatch: Math.min(i.skillOverlap, SKILL_OVERLAP_CAP) / SKILL_OVERLAP_CAP,
  };
}

/** Weighted blend of the components. Deterministic; range 0..1 (weights sum to 1). */
export function scoreWork(i: WorkScoreInput, w: WorkFeedWeights = WORK_FEED_WEIGHTS): number {
  const c = scoreComponents(i);
  return (
    w.vouch * c.vouch +
    w.comment * c.comment +
    w.engagement * c.engagement +
    w.recency * c.recency +
    w.affinity * c.affinity +
    w.skillMatch * c.skillMatch
  );
}
