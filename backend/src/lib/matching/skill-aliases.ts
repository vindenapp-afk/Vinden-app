/**
 * Skill-name canonicalisation for matching.
 *
 * Skill text is free-form on BOTH sides — a seeker types "postgres" on their
 * CV while a recruiter tags the job "postgresql" — and matching compared them
 * with exact string equality, so an obvious match scored zero.
 *
 * This is deliberately conservative. It normalises punctuation and resolves a
 * hand-listed alias table; it does NOT do edit-distance or stemming. Fuzzy
 * matching would start pairing "java"/"javascript" and "react"/"react native",
 * which is worse than the problem being fixed. Everything here is additive:
 * it can only make a genuine match visible, never invent an unrelated one.
 *
 * Used on both sides of every comparison — seeker profile, job requirements,
 * family lookup, and the SQL evidence filter (via `skillVariants`).
 */

/**
 * Comparison key: lowercase, collapse whitespace, then drop separators so
 * "node.js", "node js" and "nodejs" converge. `+` and `#` survive — dropping
 * them would turn "c++" and "c#" into "c".
 */
function key(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(/[.\-_/\s]/g, '');
}

/** canonical form → every spelling that should resolve to it. */
const ALIAS_GROUPS: Record<string, string[]> = {
  postgresql: ['postgres', 'postgre', 'psql', 'postgressql'],
  javascript: ['js', 'ecmascript'],
  typescript: ['ts'],
  python: ['py', 'python3'],
  kubernetes: ['k8s'],
  'node.js': ['node', 'nodejs'],
  'next.js': ['nextjs'],
  'react native': ['reactnative', 'rn'],
  react: ['reactjs'],
  'vue.js': ['vue', 'vuejs'],
  mongodb: ['mongo'],
  aws: ['amazonwebservices', 'amazon web services'],
  gcp: ['googlecloud', 'google cloud', 'googlecloudplatform'],
  azure: ['microsoftazure'],
  'machine learning': ['ml', 'machinelearning'],
  'deep learning': ['deeplearning'],
  nlp: ['naturallanguageprocessing'],
  'ci/cd': ['cicd', 'continuousintegration', 'continuousdelivery'],
  css: ['css3'],
  html: ['html5'],
  'rest api': ['rest', 'restapi', 'restfulapi', 'restful'],
  graphql: ['gql'],
  docker: ['containerization', 'containerisation'],
  'user research': ['userresearch', 'uxresearch'],
  'ui design': ['uidesign', 'ui'],
  'ux design': ['uxdesign', 'ux'],
  'design systems': ['designsystem', 'designsystems'],
  figma: ['figmadesign'],
  sql: ['structuredquerylanguage'],
  'c#': ['csharp'],
  'c++': ['cpp'],
  // "go" is the language's real name; "golang" is the searchable nickname.
  go: ['golang'],
  'technical writing': ['technicalwriter', 'techwriting'],
  'product management': ['productmanagement', 'productmanager', 'pm'],
  seo: ['searchengineoptimization', 'searchengineoptimisation'],
};

/** key(alias) → canonical, built once. */
const ALIAS_TO_CANONICAL: Map<string, string> = (() => {
  const m = new Map<string, string>();
  for (const [canonical, aliases] of Object.entries(ALIAS_GROUPS)) {
    m.set(key(canonical), canonical);
    for (const a of aliases) m.set(key(a), canonical);
  }
  return m;
})();

/** canonical → every stored spelling, for widening a DB `= ANY(...)` filter. */
const CANONICAL_TO_SPELLINGS: Map<string, string[]> = (() => {
  const m = new Map<string, string[]>();
  for (const [canonical, aliases] of Object.entries(ALIAS_GROUPS)) {
    m.set(canonical, [canonical, ...aliases]);
  }
  return m;
})();

/**
 * The form two skills are compared in. Unknown skills fall through to a
 * trimmed lowercase version of themselves — never dropped, never guessed at.
 */
export function canonicalSkill(raw: string): string {
  const trimmed = raw.trim().toLowerCase().replace(/\s+/g, ' ');
  if (!trimmed) return '';
  return ALIAS_TO_CANONICAL.get(key(trimmed)) ?? trimmed;
}

/** True when two free-text skills mean the same thing. */
export function sameSkill(a: string, b: string): boolean {
  const ca = canonicalSkill(a);
  return !!ca && ca === canonicalSkill(b);
}

/**
 * Every spelling a skill might be stored under, for widening SQL filters that
 * compare against authored `job_skills_required` text. Includes the input
 * itself so an unrecognised skill still matches itself.
 */
export function skillVariants(raw: string): string[] {
  const canonical = canonicalSkill(raw);
  if (!canonical) return [];
  const spellings = CANONICAL_TO_SPELLINGS.get(canonical) ?? [canonical];
  return [...new Set([raw.trim().toLowerCase(), canonical, ...spellings].filter(Boolean))];
}

/** Expand a whole evidence set to every spelling, deduped. */
export function expandSkillVariants(skills: string[]): string[] {
  return [...new Set(skills.flatMap(skillVariants))];
}
