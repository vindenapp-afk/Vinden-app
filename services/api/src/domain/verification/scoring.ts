/**
 * Vinden V1 (§0-8, WS3) — pure verification-confidence + Work-Score computation.
 * The `src/domain/ats/scoring.ts` precedent: exported weight tables, golden specs,
 * the LLM never emits the final numbers.
 *
 * Signals are `{ code, message }` (stable codes, §0-16) so `suggestions.ts`
 * pattern-matches deterministically instead of parsing prose.
 *
 * Activity folds in the free heuristic slices of doc Steps 3 (process: commit
 * count + message diversity) and 4 (timeline: date spread + burst detection)
 * computed purely from `source.commit_log[]` (§0-15) — no new weight category.
 */
import {
  BURST_FRACTION,
  BURST_MIN_COMMITS,
  BURST_WINDOW_MS,
  COMPLEXITY_SCORES,
  PDF_SUBSTANTIAL_PAGES,
  RECENT_PUSH_DAYS,
  VERIFIED_THRESHOLD,
} from './constants';
import { OwnershipResult } from './ownership';

export const VERIFICATION_WEIGHTS = { source: 0.35, ownership: 0.4, activity: 0.25 } as const;
// Renormalized from the doc's 20/15 (V1 ships complexity + completeness only).
export const WORK_SCORE_WEIGHTS = { complexity: 0.55, completeness: 0.45 } as const;

/**
 * Theoretical ceiling with perfect heuristics: source=1, activity=1,
 * ownership=OWNERSHIP_CAP(0.6) → 100·(0.35 + 0.25 + 0.4·0.6) = 84.
 * (The plan's "≈76" is the realistic ceiling with typical sub-scores.)
 * Golden-spec'd in scoring.spec.ts.
 */
export const MAX_CONFIDENCE = 84;

// ---- Sidecar payload types (wire shape — snake_case) ----

export interface SidecarCommitAuthor {
  name: string;
  email: string;
  commits: number;
}

export interface SidecarCommitLogEntry {
  date: string;
  message: string;
}

export interface SidecarGithubSource {
  exists: boolean;
  is_fork: boolean;
  archived: boolean;
  created_at: string | null;
  pushed_at: string | null;
  stars: number;
  homepage: string | null;
  license: string | null;
  default_branch: string;
  owner: { display_name: string | null; public_email: string | null; login?: string | null };
  readme_present: boolean;
  manifests: string[];
  languages: Record<string, number>;
  commit_count_sampled: number;
  commit_authors: SidecarCommitAuthor[];
  commit_log: SidecarCommitLogEntry[];
  /** GitHub accounts linked to the sampled commits (commits API page). */
  commit_accounts?: { login: string; commits: number }[];
  commit_accounts_sampled?: number;
  clone_ok: boolean;
}

export interface SidecarClassification {
  category: string;
  confidence: number;
}

export interface SidecarComplexity {
  level: string; // basic | intermediate | advanced
  reasons: string[];
}

/** Per claimed work_skill: how strongly the evidence supports it (0..100). */
export interface SidecarSkillScore {
  skill: string;
  score: number;
}

export interface GithubVerifyPayload {
  source: SidecarGithubSource;
  classification: SidecarClassification;
  complexity: SidecarComplexity;
  detected_technologies: string[];
  skill_scores?: SidecarSkillScore[];
  /** Repo files the sidecar's code sample fed to the LLM (transparency). */
  code_files_sampled?: string[];
}

export interface PdfVerifyPayload {
  meta: {
    author: string | null;
    title: string | null;
    created: string | null;
    modified: string | null;
    page_count: number;
  };
  text_signals: {
    char_count: number;
    has_abstract: boolean;
    has_references: boolean;
    has_methodology: boolean;
    has_conclusion: boolean;
  };
  extracted_authors: string[];
  classification: SidecarClassification;
  complexity: SidecarComplexity;
  detected_topics: string[];
  skill_scores?: SidecarSkillScore[];
}

/** Google Docs/Slides: PdfVerifyPayload-compatible + the Drive metadata layer.
 * Content rides `scorePdf` unchanged; `drive` feeds gdrive ownership. */
export interface GdriveVerifyPayload extends PdfVerifyPayload {
  kind: 'document' | 'presentation';
  drive: {
    name: string | null;
    created_time: string | null;
    modified_time: string | null;
    owner_display_name: string | null;
    owner_email: string | null;
  } | null;
}

/**
 * Medium: PdfVerifyPayload-shaped for `text_signals`/classification/complexity
 * (the article rides the same document LLM pipeline) but with `medium` in
 * place of PDF `meta` — Medium's evidence is platform metadata, not file
 * metadata, so it gets its own scorer rather than reusing `scorePdf`.
 */
export interface MediumVerifyPayload {
  medium: {
    post_id: string | null;
    title: string | null;
    subtitle: string | null;
    author_name: string | null;
    author_handle: string | null;
    author_url: string | null;
    publication: string | null;
    created_at: string | null;
    updated_at: string | null;
    tags: string[];
    reading_time_minutes: number | null;
    claps: number | null;
    is_paywalled: boolean;
    word_count: number;
    outbound_links: string[];
    channel: string; // json | html | rss
  };
  text_signals: PdfVerifyPayload['text_signals'];
  extracted_authors: string[];
  classification: SidecarClassification;
  complexity: SidecarComplexity;
  detected_topics: string[];
  skill_scores?: SidecarSkillScore[];
}

/**
 * Dribbble: PdfVerifyPayload-shaped for `text_signals`/classification/
 * complexity, with the shot + profile layers replacing PDF `meta`. Dribbble's
 * evidence is platform metadata read off the owner's PROFILE — the shot page
 * is WAF-blocked — so it gets its own scorer.
 */
export interface DribbbleVerifyPayload {
  shot: {
    id: string;
    slug: string | null;
    url: string;
    title: string | null;
    description: string | null;
    tags: string[];
    published_at: string | null;
    /** The load-bearing field: was it in the claimed profile's own grid? */
    listed_on_profile: boolean;
    channel: string; // profile | shot_page
  };
  profile: {
    username: string | null;
    display_name: string | null;
    profile_url: string;
    bio: string | null;
    twitter_handle: string | null;
    shots_seen: number;
    pages_scanned: number;
    /** True ⇒ the whole portfolio was scanned, so a miss is a real denial. */
    reached_end: boolean;
  };
  text_signals: PdfVerifyPayload['text_signals'];
  extracted_authors: string[];
  classification: SidecarClassification;
  complexity: SidecarComplexity;
  detected_topics: string[];
  skill_scores?: SidecarSkillScore[];
}

// ---- Result shape ----

export interface Signal {
  code: string;
  message: string;
}

export interface ScoreComponents {
  source: number; // 0..1
  ownership: number; // 0..OWNERSHIP_CAP
  activity: number; // 0..1
  complexity: number; // 0..100 (work-score side)
  completeness: number; // 0..100
  category: string;
  complexityLevel: string;
}

export interface VerificationScore {
  confidence: number; // 0..100 (≤ MAX_CONFIDENCE)
  workScore: number; // 0..100
  scoreComponents: ScoreComponents;
  strongSignals: Signal[];
  weakSignals: Signal[];
  concerns: Signal[];
}

// ---- GitHub scoring ----

export function scoreGithub(
  payload: GithubVerifyPayload,
  ownership: OwnershipResult,
  now: Date = new Date(),
): VerificationScore {
  const src = payload.source;
  const strong: Signal[] = [];
  const weak: Signal[] = [];
  const concerns: Signal[] = [];

  // Source sub-score: exists (0.6) + not-fork (+0.2) + not-archived (+0.1) + license/readme (+0.1).
  let sourceScore = src.exists ? 0.6 : 0;
  if (!src.is_fork) sourceScore += 0.2;
  else {
    concerns.push(
      sig('repository_is_fork', 'The repository is a fork, not an original, so it is not verified'),
    );
  }
  if (!src.archived) sourceScore += 0.1;
  else concerns.push(sig('repository_archived', 'The repository is archived'));
  if (src.license || src.readme_present) sourceScore += 0.1;

  if (src.readme_present) strong.push(sig('readme_present', 'The repository has a README'));
  else weak.push(sig('no_readme', 'The repository has no README'));
  if (src.license) strong.push(sig('license_present', `License detected (${src.license})`));
  else weak.push(sig('no_license', 'No license file detected'));

  const pushedRecently = isWithinDays(src.pushed_at, RECENT_PUSH_DAYS, now);
  if (pushedRecently) {
    strong.push(sig('active_recent', `Pushed within the last ${RECENT_PUSH_DAYS} days`));
  }
  if (src.homepage) {
    strong.push(sig('deployed_homepage', 'A project homepage/deployment is linked'));
  }

  // Activity: process (Step 3 lite) + timeline (Step 4 lite), from commit_log.
  const activity = scoreGithubActivity(src, strong, weak, concerns);

  applyOwnershipSignals(ownership, strong, weak, 'github');

  let confidence = combineConfidence(sourceScore, ownership.score, activity);
  // Owner decision #1: a fork, or a submission whose connected GitHub account
  // authored none of the sampled commits, is never verified, whatever the
  // spoofable name/email signals say.
  const notAuthor = ownership.unmatched.includes('github_account');
  if (src.is_fork || notAuthor) {
    confidence = Math.min(confidence, VERIFIED_THRESHOLD - 1);
  }
  if (notAuthor) {
    concerns.push(
      sig(
        'github_account_not_author',
        'Your connected GitHub account did not author the sampled commits, so the work is not verified',
      ),
    );
  }

  // Work Score: complexity map ⊕ completeness quarters.
  const complexityScore = COMPLEXITY_SCORES[payload.complexity.level] ?? COMPLEXITY_SCORES.basic;
  let completeness = 0;
  if (src.readme_present) completeness += 25;
  if (pushedRecently) completeness += 25;
  if (src.homepage) completeness += 25;
  if (!src.is_fork && !src.archived) completeness += 25;

  const workScore = combineWorkScore(complexityScore, completeness);

  return {
    confidence,
    workScore,
    scoreComponents: {
      source: round2(clamp01(sourceScore)),
      ownership: ownership.score,
      activity: round2(activity),
      complexity: complexityScore,
      completeness,
      category: payload.classification.category,
      complexityLevel: payload.complexity.level,
    },
    strongSignals: strong,
    weakSignals: weak,
    concerns,
  };
}

/**
 * §0-15 — activity sub-score from commit_log:
 *   process  = ½·min(1, count/40) + ½·min(1, diversity/0.5)
 *   timeline = clustered ? 0.15 : min(1, spreadDays/30)
 *   activity = ½·process + ½·timeline   (clone unavailable ⇒ flat 0.15)
 */
function scoreGithubActivity(
  src: SidecarGithubSource,
  strong: Signal[],
  weak: Signal[],
  concerns: Signal[],
): number {
  if (!src.clone_ok) {
    weak.push(
      sig('commit_history_unavailable', 'Commit history could not be read (clone unavailable)'),
    );
    return 0.15;
  }

  const count = src.commit_log.length;
  if (count === 0) {
    weak.push(sig('no_commits', 'The repository has no commits'));
    return 0;
  }

  // Process (Step 3 lite): count + message-diversity (unique first-words ÷ total).
  const firstWords = new Set(
    src.commit_log.map((c) => (c.message.trim().split(/\s+/)[0] ?? '').toLowerCase()),
  );
  firstWords.delete('');
  const diversity = count > 0 ? firstWords.size / count : 0;
  const process = 0.5 * Math.min(1, count / 40) + 0.5 * Math.min(1, diversity / 0.5);

  if (count < 10) {
    weak.push(sig('few_commits', `Only ${count} commits sampled`));
  }
  if (count >= 10 && diversity < 0.3) {
    weak.push(
      sig('low_message_diversity', 'Commit messages are repetitive (e.g. "wip"/"update" spam)'),
    );
  }

  // Timeline (Step 4 lite): date spread + burst detection.
  const times = src.commit_log
    .map((c) => Date.parse(c.date))
    .filter((t) => Number.isFinite(t))
    .sort((a, b) => a - b);

  let timeline: number;
  const clustered = detectBurst(times, count);
  if (clustered) {
    concerns.push(
      sig(
        'commits_clustered',
        'Most commits landed within a single hour — looks imported or squashed',
      ),
    );
    timeline = 0.15;
  } else {
    const spreadDays =
      times.length >= 2 ? (times[times.length - 1] - times[0]) / 86_400_000 : 0;
    timeline = Math.min(1, spreadDays / 30);
    if (count >= BURST_MIN_COMMITS && spreadDays >= 7) {
      strong.push(
        sig('timeline_natural', 'Commit history spreads naturally over time'),
      );
    }
  }

  return round2(clamp01(0.5 * process + 0.5 * timeline));
}

/** >BURST_FRACTION of commits inside one BURST_WINDOW_MS sliding window. */
export function detectBurst(sortedTimes: number[], total: number): boolean {
  if (total < BURST_MIN_COMMITS || sortedTimes.length < BURST_MIN_COMMITS) return false;
  let maxInWindow = 0;
  let lo = 0;
  for (let hi = 0; hi < sortedTimes.length; hi++) {
    while (sortedTimes[hi] - sortedTimes[lo] > BURST_WINDOW_MS) lo++;
    maxInWindow = Math.max(maxInWindow, hi - lo + 1);
  }
  return maxInWindow / total > BURST_FRACTION;
}

// ---- PDF scoring ----

export function scorePdf(payload: PdfVerifyPayload, ownership: OwnershipResult): VerificationScore {
  const { meta, text_signals: ts } = payload;
  const strong: Signal[] = [];
  const weak: Signal[] = [];
  const concerns: Signal[] = [];

  // Source: extractable (0.6) + metadata dates (+0.2) + structure signals (+0.2 when ≥2).
  const structureCount = [
    ts.has_abstract,
    ts.has_references,
    ts.has_methodology,
    ts.has_conclusion,
  ].filter(Boolean).length;
  let sourceScore = 0.6;
  const hasDates = !!meta.created && !!meta.modified;
  if (hasDates) sourceScore += 0.2;
  else weak.push(sig('no_metadata_dates', 'The PDF carries no creation/modification dates'));
  if (structureCount >= 2) sourceScore += 0.2;

  if (ts.has_abstract) strong.push(sig('abstract_present', 'The document has an abstract'));
  else weak.push(sig('no_abstract', 'No abstract section detected'));
  if (ts.has_references) strong.push(sig('references_present', 'References/bibliography present'));
  else weak.push(sig('no_references', 'No references section detected'));
  if (ts.has_methodology) strong.push(sig('methodology_present', 'A methodology section is present'));
  else weak.push(sig('no_methodology', 'No methodology section detected'));

  // Activity (weak timeline only, §0-15): revision gap + substance signals.
  let activity = 0.3;
  const gapMs =
    hasDates && meta.created && meta.modified
      ? Math.abs(Date.parse(meta.modified) - Date.parse(meta.created))
      : 0;
  if (Number.isFinite(gapMs) && gapMs > 86_400_000) {
    activity += 0.3;
    strong.push(
      sig('natural_revision_gap', 'The document was revised over more than a day'),
    );
  } else if (hasDates) {
    weak.push(sig('no_revision_gap', 'Created and modified dates are nearly identical'));
  }
  const substantial = meta.page_count >= PDF_SUBSTANTIAL_PAGES;
  if (substantial) activity += 0.2;
  else weak.push(sig('short_document', `Only ${meta.page_count} page(s)`));
  if (ts.has_methodology) activity += 0.1;
  if (ts.has_references) activity += 0.1;
  activity = round2(clamp01(activity));

  applyOwnershipSignals(ownership, strong, weak, 'pdf');

  const confidence = combineConfidence(sourceScore, ownership.score, activity);

  const complexityScore = COMPLEXITY_SCORES[payload.complexity.level] ?? COMPLEXITY_SCORES.basic;
  let completeness = 0;
  if (ts.has_abstract) completeness += 25;
  if (ts.has_references) completeness += 25;
  if (ts.has_methodology) completeness += 25;
  if (substantial) completeness += 25;

  const workScore = combineWorkScore(complexityScore, completeness);

  return {
    confidence,
    workScore,
    scoreComponents: {
      source: round2(clamp01(sourceScore)),
      ownership: ownership.score,
      activity,
      complexity: complexityScore,
      completeness,
      category: payload.classification.category,
      complexityLevel: payload.complexity.level,
    },
    strongSignals: strong,
    weakSignals: weak,
    concerns,
  };
}

// ---- Medium scoring ----

/** A post at/above this many words reads as a real article, not a note. */
export const MEDIUM_SUBSTANTIAL_WORDS = 800;
/** …and below this it is a stub whatever else it has going for it. */
export const MEDIUM_THIN_WORDS = 300;

/**
 * Medium article scoring (Research.md §Medium E/F/G).
 *
 * The two things that make this different from `scorePdf`:
 *  - A paywalled story truncates to ~500 words, so a thin body is not evidence
 *    of a thin article. It is recorded as a concern and the length arms are
 *    skipped rather than scored against the author.
 *  - Medium exposes no revision history (§F) — only createdAt/updatedAt — so
 *    activity is deliberately coarse and can never reach the GitHub ceiling.
 */
export function scoreMedium(
  payload: MediumVerifyPayload,
  ownership: OwnershipResult,
): VerificationScore {
  const m = payload.medium;
  const ts = payload.text_signals;
  const strong: Signal[] = [];
  const weak: Signal[] = [];
  const concerns: Signal[] = [];

  // A truncated member-only story is scored on what is publicly readable —
  // Vinden never attempts to get behind the paywall (§H).
  const truncated = m.is_paywalled;
  if (truncated) {
    concerns.push(
      sig(
        'medium_paywalled',
        'This is a member-only story, so only the public preview could be read',
      ),
    );
  }

  // Source: reachable (0.6) + real byline (+0.15) + tags (+0.1) + a full,
  // non-truncated body (+0.15).
  let sourceScore = 0.6;
  if (m.author_name || m.author_handle) {
    sourceScore += 0.15;
  } else {
    weak.push(sig('medium_no_byline', 'The post exposes no author byline'));
  }
  if (m.tags.length > 0) {
    sourceScore += 0.1;
    strong.push(sig('medium_tags_present', `Tagged: ${m.tags.slice(0, 5).join(', ')}`));
  } else {
    weak.push(sig('medium_no_tags', 'The post carries no topic tags'));
  }
  if (!truncated) sourceScore += 0.15;

  if (m.publication) {
    strong.push(sig('medium_publication', `Published in ${m.publication}`));
  }
  // Which channel survived tells the owner why a report is thin (§I).
  if (m.channel !== 'json') {
    weak.push(
      sig(
        'medium_degraded_channel',
        `Medium rate-limited the rich endpoint; read via ${m.channel} with less metadata`,
      ),
    );
  }

  // Activity (§F — coarse timestamps only, no per-paragraph history).
  let activity = 0.3;
  const created = Date.parse(m.created_at ?? '');
  const updated = Date.parse(m.updated_at ?? '');
  if (Number.isFinite(created) && Number.isFinite(updated)) {
    if (Math.abs(updated - created) > 86_400_000) {
      activity += 0.3;
      strong.push(
        sig('medium_revised', 'The article was revised more than a day after publishing'),
      );
    } else {
      weak.push(sig('medium_no_revision_gap', 'Published and last-updated times are the same'));
    }
  } else {
    weak.push(sig('medium_no_dates', 'No publication/update timestamps were readable'));
  }

  const substantial = m.word_count >= MEDIUM_SUBSTANTIAL_WORDS;
  if (substantial) {
    activity += 0.2;
    strong.push(sig('medium_substantial', `A substantial article (~${m.word_count} words)`));
  } else if (!truncated && m.word_count < MEDIUM_THIN_WORDS) {
    weak.push(sig('medium_short', `Only ~${m.word_count} words`));
  }
  if (ts.has_references) activity += 0.1;
  if (ts.has_methodology) activity += 0.1;
  activity = round2(clamp01(activity));

  applyOwnershipSignals(ownership, strong, weak, 'pdf');

  const confidence = combineConfidence(sourceScore, ownership.score, activity);

  const complexityScore = COMPLEXITY_SCORES[payload.complexity.level] ?? COMPLEXITY_SCORES.basic;
  let completeness = 0;
  if (substantial) completeness += 25;
  if (m.tags.length >= 2) completeness += 25;
  if (ts.has_conclusion || ts.has_references) completeness += 25;
  if (m.subtitle || ts.has_abstract) completeness += 25;

  const workScore = combineWorkScore(complexityScore, completeness);

  return {
    confidence,
    workScore,
    scoreComponents: {
      source: round2(clamp01(sourceScore)),
      ownership: ownership.score,
      activity,
      complexity: complexityScore,
      completeness,
      category: payload.classification.category,
      complexityLevel: payload.complexity.level,
    },
    strongSignals: strong,
    weakSignals: weak,
    concerns,
  };
}

// ---- Dribbble scoring ----

/** A designer with this many shots has a body of work, not a single upload. */
export const DRIBBBLE_ESTABLISHED_SHOTS = 5;
/** A description this long is a case-study writeup, not a caption. */
export const DRIBBBLE_SUBSTANTIAL_DESC_CHARS = 400;

/**
 * Dribbble shot scoring (Research.md §Dribbble E/F/G).
 *
 * Three things make this unlike every other scorer:
 *  - Dribbble is a VISUAL medium. The readable text is a title, a tag bag and
 *    (when the shot page is reachable, which it currently never is) a
 *    description. Thin text is normal here and is not itself a penalty.
 *  - There is no revision history of any kind (§F) — not even Medium's
 *    created/updated pair — so activity leans on the designer's body of work
 *    and the depth of the writeup instead of timestamps.
 *  - A shot missing from the profile means two very different things depending
 *    on whether the whole portfolio was scanned. Scanned-to-the-end and absent
 *    is a real ownership denial (a concern); ran-out-of-pages is merely
 *    inconclusive (a weak signal). Conflating them would accuse honest users
 *    with deep back-catalogues.
 */
export function scoreDribbble(
  payload: DribbbleVerifyPayload,
  ownership: OwnershipResult,
): VerificationScore {
  const { shot, profile, text_signals: ts } = payload;
  const strong: Signal[] = [];
  const weak: Signal[] = [];
  const concerns: Signal[] = [];

  const description = shot.description ?? '';
  const hasBody = description.length > 0 || shot.tags.length > 0;
  const established = profile.shots_seen >= DRIBBBLE_ESTABLISHED_SHOTS;
  const substantialDesc = description.length >= DRIBBBLE_SUBSTANTIAL_DESC_CHARS;

  // Source: profile readable (0.6) + shot found in it (+0.15) + something to
  // read (+0.15) + the shot page itself came through (+0.10).
  let sourceScore = 0.6;
  if (shot.listed_on_profile) {
    sourceScore += 0.15;
    strong.push(
      sig('dribbble_shot_on_profile', `The shot is published on ${profile.profile_url}`),
    );
  } else if (profile.reached_end) {
    concerns.push(
      sig(
        'dribbble_shot_not_on_profile',
        `That shot is not in this profile's ${profile.shots_seen} shots — it belongs to a different account`,
      ),
    );
  } else {
    weak.push(
      sig(
        'dribbble_shot_not_found_in_scan',
        `The shot was not among the ${profile.shots_seen} most recent shots on this profile`,
      ),
    );
  }
  if (hasBody) sourceScore += 0.15;
  else weak.push(sig('dribbble_no_shot_text', 'The shot carries no tags or description'));

  if (shot.tags.length > 0) {
    strong.push(sig('dribbble_tags_present', `Tagged: ${shot.tags.slice(0, 5).join(', ')}`));
  } else {
    weak.push(sig('dribbble_no_tags', 'The shot carries no tags'));
  }

  if (shot.channel === 'shot_page') {
    sourceScore += 0.1;
  } else {
    // Explains why a Dribbble report is thinner than a GitHub one (§I).
    weak.push(
      sig(
        'dribbble_shot_page_blocked',
        'Dribbble blocks automated reads of shot pages, so this used the profile listing instead',
      ),
    );
  }

  // Activity (§F): no revision history exists, so this is body-of-work depth.
  let activity = 0.3;
  if (established) {
    activity += 0.25;
    strong.push(
      sig('dribbble_established_profile', `${profile.shots_seen} shots published on this profile`),
    );
  } else {
    weak.push(
      sig('dribbble_sparse_profile', `Only ${profile.shots_seen} shot(s) on this profile`),
    );
  }
  if (substantialDesc) {
    activity += 0.25;
    strong.push(sig('dribbble_detailed_writeup', 'The shot has a detailed description'));
  } else if (shot.channel === 'shot_page') {
    // Only a fair criticism when the description was actually readable.
    weak.push(sig('dribbble_thin_writeup', 'The shot has little or no written context'));
  }
  if (shot.tags.length >= 3) activity += 0.2;
  activity = round2(clamp01(activity));

  applyOwnershipSignals(ownership, strong, weak, 'pdf');

  const confidence = combineConfidence(sourceScore, ownership.score, activity);

  const complexityScore = COMPLEXITY_SCORES[payload.complexity.level] ?? COMPLEXITY_SCORES.basic;
  let completeness = 0;
  if (shot.listed_on_profile) completeness += 25;
  if (description.length > 0 || ts.has_abstract) completeness += 25;
  if (shot.tags.length >= 2) completeness += 25;
  if (established) completeness += 25;

  const workScore = combineWorkScore(complexityScore, completeness);

  return {
    confidence,
    workScore,
    scoreComponents: {
      source: round2(clamp01(sourceScore)),
      ownership: ownership.score,
      activity,
      complexity: complexityScore,
      completeness,
      category: payload.classification.category,
      complexityLevel: payload.complexity.level,
    },
    strongSignals: strong,
    weakSignals: weak,
    concerns,
  };
}

// ---- Shared helpers ----

const OWNERSHIP_SIGNAL_COPY: Record<
  string,
  { matched: [string, string]; unmatched: [string, string] }
> = {
  github_account: {
    matched: [
      'github_account_matched',
      'Sampled commits are linked to your connected GitHub account',
    ],
    unmatched: [
      'github_account_not_matched',
      'No sampled commit is linked to your connected GitHub account',
    ],
  },
  github_owner_only: {
    matched: ['github_owner_only', ''],
    unmatched: [
      'github_owner_only',
      'Your account owns the repository, but the sampled commits were written by other accounts',
    ],
  },
  author_email: {
    matched: ['email_matched', 'A commit author email matches your Hatch account email'],
    unmatched: [
      'author_email_not_matched',
      'No public commit/profile email matches your Hatch account email',
    ],
  },
  author_name: {
    matched: ['name_matched', 'An author name matches your Hatch profile name'],
    unmatched: ['author_name_not_matched', 'No author name matches your Hatch profile name'],
  },
  majority_committer: {
    matched: ['majority_committer', 'You authored the majority of sampled commits'],
    unmatched: [
      'not_majority_committer',
      'The matched author does not account for most sampled commits',
    ],
  },
  byline_author: {
    matched: ['byline_matched', 'The document byline includes your name'],
    unmatched: ['byline_not_matched', 'The document byline does not include your name'],
  },
  drive_owner_email: {
    matched: ['drive_owner_email_matched', 'The Google Drive file owner email matches your Hatch account email'],
    unmatched: [
      'drive_owner_email_not_matched',
      'The Google Drive file owner email does not match (or is not public)',
    ],
  },
  drive_owner_name: {
    matched: ['drive_owner_name_matched', 'The Google Drive file owner name matches your profile name'],
    unmatched: [
      'drive_owner_name_not_matched',
      'The Google Drive file owner name does not match your profile name',
    ],
  },
  medium_author_name: {
    matched: ['medium_author_name_matched', 'The Medium byline matches your Hatch profile name'],
    unmatched: [
      'medium_author_name_not_matched',
      'The Medium byline does not match your Hatch profile name',
    ],
  },
  medium_author_handle: {
    matched: ['medium_author_handle_matched', 'The Medium @handle matches your Hatch username'],
    unmatched: [
      'medium_author_handle_not_matched',
      'The Medium @handle does not match your Hatch username',
    ],
  },
  medium_cross_links: {
    matched: [
      'medium_cross_links_matched',
      'The article links to a source you also attached to this work',
    ],
    unmatched: [
      'medium_cross_links_not_matched',
      'The article does not link to any other source attached to this work',
    ],
  },
  dribbble_shot_on_profile: {
    matched: [
      'dribbble_shot_on_profile_matched',
      'The shot is published on the Dribbble profile you linked',
    ],
    unmatched: [
      'dribbble_shot_on_profile_not_matched',
      'The shot was not found on the Dribbble profile you linked',
    ],
  },
  dribbble_author_name: {
    matched: [
      'dribbble_author_name_matched',
      'The Dribbble profile name matches your Hatch profile name',
    ],
    unmatched: [
      'dribbble_author_name_not_matched',
      'The Dribbble profile name does not match your Hatch profile name',
    ],
  },
  dribbble_author_username: {
    matched: ['dribbble_author_username_matched', 'The Dribbble handle matches your Hatch username'],
    unmatched: [
      'dribbble_author_username_not_matched',
      'The Dribbble handle does not match your Hatch username',
    ],
  },
};

function applyOwnershipSignals(
  ownership: OwnershipResult,
  strong: Signal[],
  weak: Signal[],
  kind: 'github' | 'pdf',
): void {
  for (const code of ownership.matched) {
    const copy = OWNERSHIP_SIGNAL_COPY[code];
    if (copy) strong.push(sig(copy.matched[0], copy.matched[1]));
  }
  for (const code of ownership.unmatched) {
    const copy = OWNERSHIP_SIGNAL_COPY[code];
    if (copy) weak.push(sig(copy.unmatched[0], copy.unmatched[1]));
  }
  // The cap is self-explaining (§0-2): every report says ownership is heuristic.
  const accountChecked =
    ownership.matched.includes('github_account') || ownership.unmatched.includes('github_account');
  weak.push(
    sig(
      'ownership_heuristic',
      kind === 'github' && accountChecked
        ? 'Ownership checked against your connected GitHub account plus name/email signals — capped'
        : 'Ownership estimated from public name/email signals only (no account linking) — capped',
    ),
  );
}

function combineConfidence(source: number, ownership: number, activity: number): number {
  const raw =
    VERIFICATION_WEIGHTS.source * clamp01(source) +
    VERIFICATION_WEIGHTS.ownership * ownership +
    VERIFICATION_WEIGHTS.activity * clamp01(activity);
  return Math.min(MAX_CONFIDENCE, Math.round(100 * raw));
}

function combineWorkScore(complexityScore: number, completeness: number): number {
  return Math.round(
    WORK_SCORE_WEIGHTS.complexity * complexityScore + WORK_SCORE_WEIGHTS.completeness * completeness,
  );
}

function sig(code: string, message: string): Signal {
  return { code, message };
}

function clamp01(n: number): number {
  return Math.max(0, Math.min(1, n));
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function isWithinDays(iso: string | null, days: number, now: Date): boolean {
  if (!iso) return false;
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return false;
  return now.getTime() - t <= days * 86_400_000;
}
