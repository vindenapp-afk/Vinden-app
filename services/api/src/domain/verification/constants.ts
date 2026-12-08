/**
 * Vinden V1 — verification constants (§0-16, WS3). Pure data, no imports.
 */

/**
 * A completed report counts as "verified" only at/above this confidence
 * (§0-16). Read-time — retuning it re-labels existing reports without a
 * migration. Product may retune (Appendix C #9); the ownership cap keeps the
 * ceiling ≈ 76–84, so headroom above 60 is deliberate but limited.
 */
export const VERIFIED_THRESHOLD = 60;

/**
 * Ownership sub-score hard cap (§0-2): name/email heuristics against public
 * data are spoofable, so ownership can never contribute a full weight — the
 * cap says so honestly (every report carries the `ownership_heuristic` weak
 * signal explaining it).
 */
export const OWNERSHIP_CAP = 0.6;

export const REPORT_VERSION = 'v1';

/** A push within this window counts as "recently active" (completeness +25). */
export const RECENT_PUSH_DAYS = 180;

/** Work-Score complexity mapping (WS3): basic/intermediate/advanced. */
export const COMPLEXITY_SCORES: Record<string, number> = {
  basic: 45,
  intermediate: 70,
  advanced: 90,
};

/** PDF completeness/structure: a report of ≥ this many pages is "substantial". */
export const PDF_SUBSTANTIAL_PAGES = 6;

/** Burst detection (§0-15): >80% of sampled commits inside one hour ⇒ clustered. */
export const BURST_WINDOW_MS = 60 * 60 * 1000;
export const BURST_FRACTION = 0.8;
/** Burst detection needs at least this many commits to be meaningful. */
export const BURST_MIN_COMMITS = 5;
