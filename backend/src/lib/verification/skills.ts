/**
 * Vinden V1 (§0-13) — skill canonicalization + declared∩detected intersection.
 * Pure functions: evidence-backing is computed at READ time so editing tags
 * after verification can never leave stale flags. After a completed run the
 * VerificationWorker REPLACES `work_skills` with the verified set (claimed ∪
 * detected scoring ≥ 61, vouched tags always kept) — the work card shows only
 * verified skills. Sub-threshold detections surface here as one-tap
 * `suggestedSkills` via the existing Stage-9 setWorkSkills flow.
 */

/** Curated alias map — grows over time (Appendix C #13: taxonomy). */
const SKILL_ALIASES: Record<string, string> = {
  'react.js': 'react',
  reactjs: 'react',
  'node.js': 'nodejs',
  node: 'nodejs',
  ts: 'typescript',
  js: 'javascript',
  postgres: 'postgresql',
  golang: 'go',
  k8s: 'kubernetes',
  py: 'python',
  'next.js': 'nextjs',
  next: 'nextjs',
  'vue.js': 'vue',
  vuejs: 'vue',
  'express.js': 'express',
  expressjs: 'express',
  tailwindcss: 'tailwind',
  'nest.js': 'nestjs',
  nest: 'nestjs',
  mongo: 'mongodb',
  sklearn: 'scikit-learn',
  'scikit learn': 'scikit-learn',
  tf: 'tensorflow',
  'react native': 'react-native',
  reactnative: 'react-native',
};

const MAX_SKILL_LEN = 60;
const MAX_DETECTED = 20;

/** lowercase + trim + collapse whitespace + strip wrapping punctuation → alias map. */
export function normalizeSkill(raw: string): string {
  const n = raw
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/^[^a-z0-9+#]+|[^a-z0-9+#]+$/g, '');
  return SKILL_ALIASES[n] ?? n;
}

/** Normalize + dedupe + cap a detected-technology/topic list from the sidecar. */
export function canonicalizeSkills(raw: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const r of raw) {
    if (typeof r !== 'string') continue;
    const n = normalizeSkill(r);
    if (!n || n.length > MAX_SKILL_LEN || seen.has(n)) continue;
    seen.add(n);
    out.push(n);
    if (out.length >= MAX_DETECTED) break;
  }
  return out;
}

/** One claimed skill's 0..100 evidence score, as stored in `skill_scores`. */
export interface SkillScoreEntry {
  skill: string;
  score: number;
}

/**
 * Normalize + dedupe + clamp the sidecar's per-skill scores before persisting.
 * Skill names are canonicalized so read-time lookup matches `work_skills`
 * tags through the same alias map; first entry wins on alias collisions.
 */
export function canonicalizeSkillScores(raw: unknown): SkillScoreEntry[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: SkillScoreEntry[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const { skill, score } = item as { skill?: unknown; score?: unknown };
    if (typeof skill !== 'string' || typeof score !== 'number' || !Number.isFinite(score)) continue;
    const n = normalizeSkill(skill);
    if (!n || n.length > MAX_SKILL_LEN || seen.has(n)) continue;
    seen.add(n);
    out.push({ skill: n, score: Math.max(0, Math.min(100, Math.round(score))) });
    if (out.length >= MAX_DETECTED) break;
  }
  return out;
}

export interface SkillEvidence {
  /** Every declared tag, flagged when the pipeline detected it (declared ∩ detected). */
  skills: { skill: string; evidenceBacked: boolean; score: number | null }[];
  /** detected − declared (owner-only in the API): one-tap addition candidates. */
  suggestedSkills: string[];
}

/**
 * Read-time intersection (§0-13). `declared` = the work's current `work_skills`
 * tags (user-authored free text); `detected` = the report's canonicalized
 * `detected_skills`; `scores` = the report's per-skill evidence scores
 * (null for tags added after the verify run — recompute stays pure).
 */
export function computeSkillEvidence(
  declared: string[],
  detected: string[],
  scores: SkillScoreEntry[] = [],
): SkillEvidence {
  const detectedSet = new Set(detected.map(normalizeSkill));
  const declaredSet = new Set(declared.map(normalizeSkill));
  const scoreBySkill = new Map(scores.map((s) => [normalizeSkill(s.skill), s.score]));
  return {
    skills: declared.map((skill) => ({
      skill,
      evidenceBacked: detectedSet.has(normalizeSkill(skill)),
      score: scoreBySkill.get(normalizeSkill(skill)) ?? null,
    })),
    suggestedSkills: detected.filter((d) => !declaredSet.has(normalizeSkill(d))),
  };
}
