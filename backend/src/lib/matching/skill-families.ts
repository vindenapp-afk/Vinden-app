/**
 * Skill → role-family taxonomy for job matching.
 *
 * WHY THIS EXISTS ALONGSIDE EMBEDDINGS: cosine similarity does not separate
 * disciplines reliably. "Senior Frontend Engineer" and "Senior Backend
 * Engineer" embed very close together — both are senior engineering roles at
 * software companies — so a purely semantic feed happily shows a backend
 * engineer UI/UX roles. The family layer is the explicit discipline signal
 * that embeddings smear: it is what makes a backend profile surface database
 * roles (adjacent) while pushing design roles to the floor (unrelated).
 *
 * Coverage is deliberately partial. Unknown skills contribute nothing to the
 * family distribution rather than guessing — the semantic score already
 * handles the long tail. Keep entries lowercase; skills are lowercased app-side
 * on both the work_skills and job_skills_required sides.
 */

import { canonicalSkill } from './skill-aliases';

export const FAMILIES = [
  'backend',
  'frontend',
  'mobile',
  'data',
  'ml',
  'devops',
  'design',
  'product',
  'marketing',
  'sales',
  'qa',
  'writing',
] as const;
export type Family = (typeof FAMILIES)[number];

/** skill → families it belongs to (a skill may span two, e.g. sql). */
const SKILL_FAMILIES: Record<string, Family[]> = {
  // backend
  python: ['backend'],
  java: ['backend'],
  go: ['backend'],
  golang: ['backend'],
  rust: ['backend'],
  'c#': ['backend'],
  ruby: ['backend'],
  php: ['backend'],
  'node.js': ['backend'],
  nodejs: ['backend'],
  express: ['backend'],
  django: ['backend'],
  flask: ['backend'],
  fastapi: ['backend'],
  spring: ['backend'],
  nestjs: ['backend'],
  rails: ['backend'],
  api: ['backend'],
  'rest api': ['backend'],
  graphql: ['backend', 'frontend'],
  grpc: ['backend'],
  microservices: ['backend'],
  redis: ['backend', 'devops'],
  rabbitmq: ['backend'],
  kafka: ['backend', 'data'],
  celery: ['backend'],
  bullmq: ['backend'],

  // data (databases sit here AND in backend — this adjacency is the point)
  sql: ['data', 'backend'],
  postgresql: ['data', 'backend'],
  postgres: ['data', 'backend'],
  mysql: ['data', 'backend'],
  mongodb: ['data', 'backend'],
  elasticsearch: ['data', 'backend'],
  'database design': ['data', 'backend'],
  'data modelling': ['data', 'backend'],
  'data modeling': ['data', 'backend'],
  etl: ['data'],
  airflow: ['data'],
  dbt: ['data'],
  spark: ['data'],
  pandas: ['data', 'ml'],
  numpy: ['data', 'ml'],
  tableau: ['data'],
  'power bi': ['data'],
  dashboards: ['data'],
  analytics: ['data', 'product'],
  experimentation: ['data', 'product'],
  'data warehouse': ['data'],
  snowflake: ['data'],
  bigquery: ['data'],

  // ml
  pytorch: ['ml'],
  tensorflow: ['ml'],
  'scikit-learn': ['ml'],
  nlp: ['ml'],
  'computer vision': ['ml'],
  llm: ['ml'],
  mlops: ['ml', 'devops'],
  'machine learning': ['ml'],
  'deep learning': ['ml'],
  embeddings: ['ml'],

  // frontend
  react: ['frontend'],
  vue: ['frontend'],
  angular: ['frontend'],
  svelte: ['frontend'],
  'next.js': ['frontend'],
  nextjs: ['frontend'],
  typescript: ['frontend', 'backend'],
  javascript: ['frontend', 'backend'],
  html: ['frontend'],
  css: ['frontend'],
  tailwind: ['frontend'],
  sass: ['frontend'],
  redux: ['frontend'],
  accessibility: ['frontend', 'design'],
  'web performance': ['frontend'],
  webpack: ['frontend'],

  // mobile
  'react native': ['mobile', 'frontend'],
  expo: ['mobile'],
  swift: ['mobile'],
  swiftui: ['mobile'],
  kotlin: ['mobile'],
  flutter: ['mobile'],
  ios: ['mobile'],
  android: ['mobile'],

  // devops
  kubernetes: ['devops'],
  docker: ['devops'],
  terraform: ['devops'],
  aws: ['devops'],
  gcp: ['devops'],
  azure: ['devops'],
  ci: ['devops', 'qa'],
  'ci/cd': ['devops'],
  observability: ['devops'],
  linux: ['devops'],
  networking: ['devops'],
  sre: ['devops'],

  // design
  figma: ['design'],
  sketch: ['design'],
  'design systems': ['design'],
  'ui design': ['design'],
  'ux design': ['design'],
  'user research': ['design', 'product'],
  wireframing: ['design'],
  prototyping: ['design'],
  interviewing: ['design', 'product'],
  synthesis: ['design', 'product'],
  illustration: ['design'],
  branding: ['design', 'marketing'],
  typography: ['design'],
  'motion design': ['design'],

  // product
  'product strategy': ['product'],
  roadmapping: ['product'],
  'product management': ['product'],
  'stakeholder management': ['product'],
  'go-to-market': ['product', 'marketing'],

  // marketing
  seo: ['marketing'],
  sem: ['marketing'],
  'content marketing': ['marketing', 'writing'],
  copywriting: ['marketing', 'writing'],
  lifecycle: ['marketing'],
  'email marketing': ['marketing'],
  'social media': ['marketing'],
  'performance marketing': ['marketing'],
  'growth marketing': ['marketing'],

  // sales
  'sales development': ['sales'],
  crm: ['sales'],
  negotiation: ['sales'],
  'account management': ['sales'],
  'business development': ['sales'],

  // qa
  playwright: ['qa'],
  cypress: ['qa'],
  selenium: ['qa'],
  'test automation': ['qa'],
  'manual testing': ['qa'],
  jest: ['qa', 'frontend'],

  // writing
  'technical writing': ['writing'],
  'api documentation': ['writing'],
  markdown: ['writing'],
  editing: ['writing'],
};

/**
 * Role-title keywords → family. Titles are a stronger discipline signal than
 * any single skill ("Data Analyst" is unambiguous where "python" is not), so a
 * title hit is weighted above skill hits when classifying a job.
 */
const TITLE_FAMILIES: [RegExp, Family][] = [
  [/\b(back[- ]?end|backend|server[- ]?side|platform engineer|api engineer)\b/i, 'backend'],
  [/\b(front[- ]?end|frontend|web engineer|ui engineer)\b/i, 'frontend'],
  [/\b(mobile|ios|android|react native)\b/i, 'mobile'],
  [/\b(data (analyst|engineer|scientist)|analytics|business intelligence|bi )\b/i, 'data'],
  [/\b(database|dba|data platform)\b/i, 'data'],
  [/\b(machine learning|ml engineer|ai engineer|research scientist|nlp)\b/i, 'ml'],
  [/\b(devops|sre|site reliability|infrastructure|platform|cloud engineer)\b/i, 'devops'],
  [/\b(designer|design|ux|ui\/ux|user experience|creative)\b/i, 'design'],
  [/\b(product manager|product owner|program manager|product lead)\b/i, 'product'],
  [/\b(marketing|growth|brand|content strateg)\b/i, 'marketing'],
  [/\b(sales|account executive|business development|customer success)\b/i, 'sales'],
  [/\b(qa|quality assurance|test engineer|sdet)\b/i, 'qa'],
  [/\b(technical writer|content writer|documentation)\b/i, 'writing'],
];

/**
 * Cross-discipline adjacency. Pairs listed here are "near misses" a candidate
 * can plausibly cross into; everything unlisted is unrelated and gets the floor
 * multiplier. Symmetric — declared once, read both ways.
 */
const ADJACENT: [Family, Family][] = [
  ['backend', 'data'],
  ['backend', 'devops'],
  ['backend', 'ml'],
  ['backend', 'frontend'], // full-stack is common enough to be a near miss
  ['data', 'ml'],
  ['data', 'product'],
  ['devops', 'ml'],
  ['devops', 'qa'],
  ['frontend', 'design'],
  ['frontend', 'mobile'],
  ['frontend', 'qa'],
  ['design', 'product'],
  ['product', 'marketing'],
  ['marketing', 'writing'],
  ['marketing', 'sales'],
  ['writing', 'design'],
];

const ADJACENCY: Map<Family, Set<Family>> = (() => {
  const m = new Map<Family, Set<Family>>(FAMILIES.map((f) => [f, new Set<Family>()]));
  for (const [a, b] of ADJACENT) {
    m.get(a)!.add(b);
    m.get(b)!.add(a);
  }
  return m;
})();

/**
 * Families a single skill belongs to. Unknown skills map to nothing.
 * Canonicalised first so alias spellings ("k8s", "postgres") resolve rather
 * than falling through as unrecognised.
 */
export function familiesForSkill(skill: string): Family[] {
  const canonical = canonicalSkill(skill);
  return SKILL_FAMILIES[canonical] ?? SKILL_FAMILIES[skill.trim().toLowerCase()] ?? [];
}

/**
 * Weighted family distribution for a set of weighted skills, normalised so the
 * values sum to 1. A skill spanning two families splits its weight between
 * them, so `sql` does not count as a full vote for both.
 */
export function familyDistribution(skills: { skill: string; weight: number }[]): Map<Family, number> {
  const dist = new Map<Family, number>();
  let total = 0;
  for (const { skill, weight } of skills) {
    const fams = familiesForSkill(skill);
    if (fams.length === 0 || weight <= 0) continue;
    const share = weight / fams.length;
    for (const f of fams) {
      dist.set(f, (dist.get(f) ?? 0) + share);
      total += share;
    }
  }
  if (total > 0) for (const [f, v] of dist) dist.set(f, v / total);
  return dist;
}

/**
 * Classify a job. The title is worth `TITLE_WEIGHT` skill-hits because it is
 * the least ambiguous signal available.
 */
const TITLE_WEIGHT = 3;

export function jobFamilies(roleTitle: string, skills: string[]): Map<Family, number> {
  const weighted: { skill: string; weight: number }[] = skills.map((skill) => ({ skill, weight: 1 }));
  const dist = familyDistribution(weighted);

  const titleHits = TITLE_FAMILIES.filter(([re]) => re.test(roleTitle)).map(([, f]) => f);
  if (titleHits.length === 0) return dist;

  // Re-normalise title votes in alongside the skill distribution.
  const merged = new Map<Family, number>(dist);
  const perHit = TITLE_WEIGHT / titleHits.length;
  for (const f of titleHits) merged.set(f, (merged.get(f) ?? 0) + perHit);
  const total = [...merged.values()].reduce((a, b) => a + b, 0);
  if (total > 0) for (const [f, v] of merged) merged.set(f, v / total);
  return merged;
}

/** Multipliers applied to a job's score based on discipline distance. */
export const FAMILY_FACTORS = { same: 1, adjacent: 0.55, unrelated: 0.12 } as const;

/**
 * How well a job's discipline matches a seeker's. Returns a multiplier in
 * [FAMILY_FACTORS.unrelated, 1] plus the families that drove the decision, so
 * the API can explain the match instead of just asserting a number.
 *
 * A seeker family counts as "held" once it clears MIN_SEEKER_SHARE of their
 * distribution — this stops one stray `figma` tag on a backend engineer's work
 * from making every design role look like a match.
 */
const MIN_SEEKER_SHARE = 0.12;

export function familyFit(
  seeker: Map<Family, number>,
  job: Map<Family, number>,
): { factor: number; matched: Family[]; jobFamily: Family | null } {
  const jobRanked = [...job.entries()].sort((a, b) => b[1] - a[1]);
  const jobFamily = jobRanked[0]?.[0] ?? null;

  // No usable signal on either side → stay neutral rather than punish.
  if (seeker.size === 0 || jobRanked.length === 0) {
    return { factor: 1, matched: [], jobFamily };
  }

  const held = new Set(
    [...seeker.entries()].filter(([, v]) => v >= MIN_SEEKER_SHARE).map(([f]) => f),
  );
  if (held.size === 0) return { factor: 1, matched: [], jobFamily };

  // Weight the verdict by how much of the JOB sits in families the seeker
  // holds, so a job spanning backend+data still scores well for a backend
  // profile even though `data` is only adjacent.
  let factor = 0;
  const matched: Family[] = [];
  for (const [f, share] of jobRanked) {
    let f2: number = FAMILY_FACTORS.unrelated;
    if (held.has(f)) {
      f2 = FAMILY_FACTORS.same;
      matched.push(f);
    } else if ([...held].some((h) => ADJACENCY.get(h)?.has(f))) {
      f2 = FAMILY_FACTORS.adjacent;
    }
    factor += share * f2;
  }
  return { factor: Math.min(1, factor), matched, jobFamily };
}
