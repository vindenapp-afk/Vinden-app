/**
 * Pure, deterministic job↔seeker scoring. No I/O — the same shape as
 * `domain/ats/scoring.ts`, and unit-testable without a database.
 *
 * The seeker's skill profile is assembled from four sources at different trust
 * levels, because "I typed this into my profile" and "Vinden read this out of
 * a repo I proved I own" are not the same claim:
 *
 *   verified work skill  → 1.00 × (perSkillScore/100)   strongest
 *   résumé keyword       → 0.70                          parsed, not proven
 *   claimed work skill   → 0.45                          asserted on own work
 *   profile skill        → 0.30                          free-text self-report
 *
 * Vouches multiply the winning weight (capped) — social proof on top of the
 * source, never a substitute for it. A skill present in several sources takes
 * the MAX rather than the sum, so listing the same skill everywhere cannot
 * out-weigh a genuinely verified one.
 */

import { VERIFIED_THRESHOLD } from '../../../domain/verification/constants';
import { canonicalSkill } from './skill-aliases';
import { Family, familyDistribution, familyFit, jobFamilies } from './skill-families';

export const SOURCE_WEIGHTS = {
  verifiedWork: 1.0,
  resume: 0.7,
  claimedWork: 0.45,
  profile: 0.3,
} as const;

export type SkillSource = keyof typeof SOURCE_WEIGHTS;

/** Blend of the four score components. Sums to 1. */
export const MATCH_WEIGHTS = {
  /** Cosine similarity between the seeker profile and job embeddings. */
  semantic: 0.4,
  /** Weighted exact-skill overlap — the part that rewards verified skills. */
  lexical: 0.4,
  /** Freshness, so a perfect match from 60 days ago doesn't pin the top slot. */
  recency: 0.1,
  /** Urgency + recruiter responsiveness. */
  signals: 0.1,
} as const;

/** Vouches cap out at +30%: meaningful, never dominant. */
const VOUCH_CAP = 0.3;
const VOUCH_RATE = 0.12;

/** Half-life for the recency component, in days. */
const RECENCY_HALF_LIFE_DAYS = 21;

export interface SkillClaim {
  skill: string;
  source: SkillSource;
  /** 0..100, verified work skills only (per-skill Vinden score). */
  score?: number | null;
  /** Distinct vouchers for this skill across the user's works. */
  vouchCount?: number;
}

export interface WeightedSkill {
  skill: string;
  weight: number;
  source: SkillSource;
  verified: boolean;
}

/**
 * Collapse raw claims into one weighted entry per skill (highest-trust source
 * wins), then apply the vouch multiplier.
 */
export function buildSkillProfile(claims: SkillClaim[]): WeightedSkill[] {
  const best = new Map<string, WeightedSkill & { vouchCount: number }>();

  for (const c of claims) {
    // Canonicalise on the way in so "postgres" from a CV and "postgresql" from
    // a work tag collapse into one weighted entry rather than two half-weights.
    const skill = canonicalSkill(c.skill);
    if (!skill) continue;

    let weight = SOURCE_WEIGHTS[c.source];
    // A verified skill is only as strong as its evidence score. A verified work
    // predating per-skill scoring has no entry — fall back to the verification
    // threshold rather than zeroing a skill that IS evidence-backed.
    if (c.source === 'verifiedWork') {
      weight *= Math.max(0, Math.min(100, c.score ?? VERIFIED_THRESHOLD)) / 100;
    }
    if (weight <= 0) continue;

    const prev = best.get(skill);
    const vouchCount = Math.max(prev?.vouchCount ?? 0, c.vouchCount ?? 0);
    if (!prev || weight > prev.weight) {
      best.set(skill, {
        skill,
        weight,
        source: c.source,
        verified: c.source === 'verifiedWork',
        vouchCount,
      });
    } else {
      prev.vouchCount = vouchCount;
      // Keep the verified flag even when a higher-weighted source won, so the
      // UI can still say "verified" about a skill that is also on the résumé.
      prev.verified = prev.verified || c.source === 'verifiedWork';
    }
  }

  return [...best.values()]
    .map(({ vouchCount, ...s }) => ({
      ...s,
      weight: s.weight * (1 + Math.min(VOUCH_CAP, VOUCH_RATE * Math.log1p(vouchCount))),
    }))
    .sort((a, b) => b.weight - a.weight || a.skill.localeCompare(b.skill));
}

/**
 * The text handed to the embedding model. Skills lead in weight order (the
 * model reads earlier tokens as more topical) and the headline anchors
 * seniority/discipline that bare skill lists lose.
 */
export function seekerProfileText(headline: string | null, skills: WeightedSkill[]): string {
  const top = skills.slice(0, 25).map((s) => s.skill);
  const verified = skills.filter((s) => s.verified).slice(0, 12).map((s) => s.skill);
  return [
    headline?.trim() || 'Professional',
    top.length ? `Skills: ${top.join(', ')}.` : '',
    verified.length ? `Verified expertise: ${verified.join(', ')}.` : '',
  ]
    .filter(Boolean)
    .join(' ');
}

/** The job side of the same contract — title first, description truncated. */
export function jobProfileText(job: {
  roleTitle: string;
  companyName?: string | null;
  tagline?: string | null;
  skills: string[];
  description?: string | null;
}): string {
  return [
    job.roleTitle,
    job.companyName ? `at ${job.companyName}.` : '',
    job.tagline ? `${job.tagline}.` : '',
    job.skills.length ? `Required skills: ${job.skills.join(', ')}.` : '',
    (job.description ?? '').trim().slice(0, 1200),
  ]
    .filter(Boolean)
    .join(' ');
}

export function cosine(a: number[], b: number[]): number {
  if (a.length !== b.length || a.length === 0) return 0;
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  if (na === 0 || nb === 0) return 0;
  return dot / (Math.sqrt(na) * Math.sqrt(nb));
}

/**
 * Observed cosine band for the configured embedding model, used to rescale raw
 * similarity into a usable 0..1 spread.
 *
 * THESE ARE MODEL-SPECIFIC AND MEASURED, NOT GUESSED. For
 * `llama-text-embed-v2` a seeker profile against a pool of real job postings
 * spans ≈0.22 (a backend profile vs "UX Research Intern") to ≈0.67 (vs "Backend
 * Engineer"). Different models sit in very different bands — e5-family models,
 * for instance, park everything above 0.6 — so re-measure before swapping
 * models, or the semantic term silently clamps to a constant and contributes
 * nothing. `scripts/explain-match.ts` prints the per-job `sem` column; if it is
 * all 0.00 or all 1.00, this band is wrong.
 */
export const COSINE_FLOOR = 0.2;
export const COSINE_CEILING = 0.75;

export function normaliseCosine(cos: number): number {
  return Math.max(0, Math.min(1, (cos - COSINE_FLOOR) / (COSINE_CEILING - COSINE_FLOOR)));
}

export interface JobScoreInput {
  roleTitle: string;
  requiredSkills: string[];
  postedAt: Date | null;
  urgency: string;
  recruiterActive: boolean;
  /**
   * Raw cosine between the seeker and job vectors, or null when either side is
   * un-embedded. Supplied by the caller because pgvector computes it in SQL —
   * shipping 1024 floats per candidate to score them here would be wasteful.
   */
  cosine?: number | null;
}

export interface MatchBreakdown {
  score: number;
  semantic: number;
  lexical: number;
  recency: number;
  signals: number;
  familyFactor: number;
  /** Seeker skills the job explicitly requires — the "why" shown on the card. */
  matchedSkills: string[];
  matchedVerifiedSkills: string[];
  jobFamily: Family | null;
}

/**
 * Score one job against a prepared seeker profile. `job.cosine` may be null (no
 * embeddings configured, or the job not yet indexed) — the semantic weight is
 * then redistributed onto lexical, so partially-indexed data never ranks below
 * unindexed data just because a term is missing.
 */
export function scoreJob(
  job: JobScoreInput,
  seeker: {
    skills: WeightedSkill[];
    families: Map<Family, number>;
  },
  now: Date = new Date(),
): MatchBreakdown {
  // Profile skills are already canonical (buildSkillProfile normalises on the
  // way in); the job's are authored free text, so canonicalise those too —
  // otherwise a CV saying "postgres" scores zero against a job tagged
  // "postgresql".
  const bySkill = new Map(seeker.skills.map((s) => [canonicalSkill(s.skill), s]));
  const required = job.requiredSkills
    .map((s) => ({ label: s.trim().toLowerCase(), canonical: canonicalSkill(s) }))
    .filter((r) => r.canonical);

  // ---- lexical: share of the job's requirements the seeker can evidence ----
  let hit = 0;
  const matchedSkills: string[] = [];
  const matchedVerifiedSkills: string[] = [];
  for (const r of required) {
    const s = bySkill.get(r.canonical);
    if (!s) continue;
    hit += Math.min(1, s.weight);
    // Report the JOB's own wording — the chip should read as the posting wrote it.
    matchedSkills.push(r.label);
    if (s.verified) matchedVerifiedSkills.push(r.label);
  }
  const lexical = required.length > 0 ? Math.min(1, hit / required.length) : 0;

  // ---- semantic ----
  const canEmbed = job.cosine != null;
  const semantic = canEmbed ? normaliseCosine(job.cosine!) : 0;

  // ---- recency ----
  const ageDays = job.postedAt ? (now.getTime() - job.postedAt.getTime()) / 86_400_000 : 365;
  const recency = Math.pow(0.5, Math.max(0, ageDays) / RECENCY_HALF_LIFE_DAYS);

  // ---- signals ----
  const signals = (job.urgency === 'hiring_urgently' ? 0.6 : 0) + (job.recruiterActive ? 0.4 : 0);

  // Redistribute the semantic weight onto lexical when there is no vector on
  // either side, so partially-indexed data doesn't rank below unindexed data.
  const w = canEmbed
    ? MATCH_WEIGHTS
    : {
        ...MATCH_WEIGHTS,
        semantic: 0,
        lexical: MATCH_WEIGHTS.lexical + MATCH_WEIGHTS.semantic,
      };

  const base =
    w.semantic * semantic + w.lexical * lexical + w.recency * recency + w.signals * signals;

  const fit = familyFit(
    seeker.families,
    jobFamilies(
      job.roleTitle,
      required.map((r) => r.canonical),
    ),
  );

  return {
    score: base * fit.factor,
    semantic,
    lexical,
    recency,
    signals,
    familyFactor: fit.factor,
    matchedSkills,
    matchedVerifiedSkills,
    jobFamily: fit.jobFamily,
  };
}

/** Family distribution for a prepared profile — computed once per feed request. */
export function seekerFamilies(skills: WeightedSkill[]): Map<Family, number> {
  return familyDistribution(skills);
}
