/**
 * Stage 7 (WS7.1) / Stage 8 (WS6.3) — pure, deterministic ATS scorer. No I/O, no
 * Date, no randomness: identical inputs always yield identical integers (dev-plan
 * D2). LLM nondeterminism can't leak in — `resumeKeywords` is stored data
 * captured once at parse time. The five returned scores ARE the breakdown Stage
 * 8's recruiter surface renders (skill / portfolio / experience-level /
 * profile-completeness bars + the blended overall).
 */

/** Weights flagged for product review (Appendix C #1). One source of truth. */
export const ATS_WEIGHTS = {
  skill: 0.4,
  roleFit: 0.2,
  portfolio: 0.2,
  experience: 0.1,
  completeness: 0.1,
} as const;

/** Profile-completeness checklist weights (sum to 100). */
export const COMPLETENESS_WEIGHTS = {
  headline: 10,
  avatar: 10,
  experience: 15,
  education: 10,
  skills: 15, // ≥3 skills
  resume: 20,
  portfolio: 15,
  socialLink: 5,
} as const;

export interface AtsJobInput {
  requiredSkills: string[];
  roleTitle: string;
}

export interface AtsSeekerInput {
  skills: string[]; // user_skills
  resumeKeywords: string[]; // candidate_resumes.keywords ([] when absent/failed)
  headline: string | null;
  roleProfiles: {
    jobTitle?: string | null;
    primarySkill?: string | null;
    industry?: string | null;
    experienceLevel?: string | null;
  }[];
  portfolios: {
    title: string;
    shortDescription: string | null;
    workType: string;
    projectCategory: string | null;
  }[]; // published only
  // Stage 8 (WS6.3) — profile-completeness inputs.
  hasAvatar: boolean;
  hasResume: boolean;
  experienceCount: number;
  educationCount: number;
  socialLinkCount: number;
}

export interface AtsScores {
  matchScore: number;
  skillMatchScore: number;
  portfolioRelevanceScore: number;
  experienceLevelScore: number;
  profileCompletenessScore: number;
}

/** Lowercase + trim a raw skill/keyword string; drop empties. */
function normSkill(s: string): string {
  return s.trim().toLowerCase();
}

/** Tokenize free text on non-alphanumerics; drop tokens shorter than 3 chars. */
function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^a-z0-9]+/i)
    .filter((t) => t.length >= 3);
}

function toSet(values: string[]): Set<string> {
  const out = new Set<string>();
  for (const v of values) {
    const n = normSkill(v);
    if (n) out.add(n);
  }
  return out;
}

/** Percentage of `required` covered by `have` (0 when nothing required). */
function coverage(required: Set<string>, have: Set<string>): number {
  if (required.size === 0) return 0;
  let hit = 0;
  for (const r of required) if (have.has(r)) hit++;
  return (hit / required.size) * 100;
}

// ---- Experience-level heuristic (v0) ------------------------------------

// Seniority bands, low → high. A title/level string maps to the HIGHEST band
// whose keywords it contains, or null when there is no signal.
const SENIORITY_BANDS: { band: number; keywords: string[] }[] = [
  {
    band: 0,
    keywords: ['intern', 'internship', 'junior', 'jr', 'associate', 'trainee', 'entry', 'fresher'],
  },
  { band: 1, keywords: ['mid', 'intermediate'] },
  { band: 2, keywords: ['senior', 'sr', 'lead', 'staff'] },
  { band: 3, keywords: ['principal', 'head', 'director', 'vp', 'chief', 'cto', 'ceo'] },
];

// Experience-level strings (role_profiles.experience_level) → band.
const LEVEL_TO_BAND: { band: number; keywords: string[] }[] = [
  { band: 0, keywords: ['fresher', 'entry', 'intern', 'junior', '0-1', '1-2', '<1', '<2'] },
  { band: 1, keywords: ['mid', 'intermediate', '3-5', '2-4'] },
  { band: 2, keywords: ['senior', 'lead', '6-10', '5-10'] },
  { band: 3, keywords: ['principal', 'head', 'director', '15+', '10+', '11+'] },
];

function bandOf(text: string, table: { band: number; keywords: string[] }[]): number | null {
  const t = text.toLowerCase();
  let best: number | null = null;
  for (const { band, keywords } of table) {
    if (keywords.some((k) => t.includes(k))) best = best === null ? band : Math.max(best, band);
  }
  return best;
}

/** v0 experience-level match. No title seniority token ⇒ neutral 50 (jobs have
 *  no experience requirement — arch §14.1). */
export function experienceLevelScore(roleTitle: string, seeker: AtsSeekerInput): number {
  const titleBand = bandOf(roleTitle, SENIORITY_BANDS);
  if (titleBand === null) return 50;
  let applicantBand: number | null = null;
  for (const rp of seeker.roleProfiles) {
    const b = rp.experienceLevel ? bandOf(rp.experienceLevel, LEVEL_TO_BAND) : null;
    if (b !== null) applicantBand = applicantBand === null ? b : Math.max(applicantBand, b);
  }
  if (applicantBand === null) return 50; // no comparable signal
  const diff = Math.abs(titleBand - applicantBand);
  if (diff === 0) return 100;
  if (diff === 1) return 60;
  return 20;
}

/** Weighted checklist of stored profile data (sum of matched weights, 0–100). */
export function profileCompletenessScore(seeker: AtsSeekerInput): number {
  let score = 0;
  const W = COMPLETENESS_WEIGHTS;
  if ((seeker.headline ?? '').trim().length > 0) score += W.headline;
  if (seeker.hasAvatar) score += W.avatar;
  if (seeker.experienceCount >= 1) score += W.experience;
  if (seeker.educationCount >= 1) score += W.education;
  if (seeker.skills.filter((s) => normSkill(s)).length >= 3) score += W.skills;
  if (seeker.hasResume) score += W.resume;
  if (seeker.portfolios.length >= 1) score += W.portfolio;
  if (seeker.socialLinkCount >= 1) score += W.socialLink;
  return Math.max(0, Math.min(100, score));
}

export function scoreApplication(job: AtsJobInput, seeker: AtsSeekerInput): AtsScores {
  const requiredSkills = toSet(job.requiredSkills);

  // ---- skill_match_score: (user_skills ∪ résumé keywords) ∩ required ----
  const seekerSkills = toSet([...seeker.skills, ...seeker.resumeKeywords]);
  const skillMatchScore = Math.round(coverage(requiredSkills, seekerSkills));

  // ---- portfolio_relevance_score: job tokens covered by portfolio text ----
  const jobTokens = new Set<string>([...requiredSkills, ...tokenize(job.roleTitle)]);
  const portfolioTokens = new Set<string>();
  for (const p of seeker.portfolios) {
    for (const t of tokenize(
      [p.title, p.shortDescription ?? '', p.workType, p.projectCategory ?? ''].join(' '),
    )) {
      portfolioTokens.add(t);
    }
  }
  const portfolioRelevanceScore =
    seeker.portfolios.length === 0 ? 0 : Math.round(coverage(jobTokens, portfolioTokens));

  // ---- internal role_fit (not stored): role-title tokens covered by profile ----
  const roleTitleTokens = new Set(tokenize(job.roleTitle));
  const profileTokens = new Set<string>();
  for (const t of tokenize(seeker.headline ?? '')) profileTokens.add(t);
  for (const rp of seeker.roleProfiles) {
    for (const t of tokenize(
      [rp.jobTitle ?? '', rp.primarySkill ?? '', rp.industry ?? ''].join(' '),
    )) {
      profileTokens.add(t);
    }
  }
  const roleFit = Math.round(coverage(roleTitleTokens, profileTokens));

  // ---- Stage 8 components ----
  const expScore = experienceLevelScore(job.roleTitle, seeker);
  const completeness = profileCompletenessScore(seeker);

  // ---- weighted blend, clamped 0–100 ----
  const blended =
    ATS_WEIGHTS.skill * skillMatchScore +
    ATS_WEIGHTS.roleFit * roleFit +
    ATS_WEIGHTS.portfolio * portfolioRelevanceScore +
    ATS_WEIGHTS.experience * expScore +
    ATS_WEIGHTS.completeness * completeness;
  const matchScore = Math.max(0, Math.min(100, Math.round(blended)));

  return {
    matchScore,
    skillMatchScore,
    portfolioRelevanceScore,
    experienceLevelScore: expScore,
    profileCompletenessScore: completeness,
  };
}
