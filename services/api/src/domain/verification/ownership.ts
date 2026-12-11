/**
 * Vinden V1 (§0-2/§0-7) — pure ownership evidence matcher. The sidecar returns
 * RAW evidence; Nest matches it here against the Hatch profile's name/email
 * and, for GitHub submissions, the author's connected GitHub login. Name and
 * email signals are spoofable, which is why the score is hard-capped at
 * OWNERSHIP_CAP (0.6). The GitHub account arm is not: GitHub links a commit to
 * an account by a verified email, so it carries the largest weight
 * (owner decision #1).
 *
 * Deterministic and golden-testable: case/diacritic-normalized comparisons,
 * token-set name matching (subset ⇒ match, so "Harsh" vs "Harsh Jha" passes —
 * the Appendix-B nickname rule).
 */
import { OWNERSHIP_CAP } from './constants';

export interface HatchUserIdentity {
  name: string | null;
  email: string | null;
}

export interface GithubOwnershipEvidence {
  kind: 'github';
  ownerDisplayName: string | null;
  ownerPublicEmail: string | null;
  commitAuthors: { name: string; email: string; commits: number }[];
  commitCountSampled: number;
  /** The author's connected GitHub login; null for legacy runs without a submission. */
  connectedLogin?: string | null;
  /** The repository owner's login (user or organization). */
  ownerLogin?: string | null;
  /** GitHub accounts GitHub linked to the sampled commits. */
  commitAccounts?: { login: string; commits: number }[];
  /** Commits in that sample, linked to an account or not. */
  commitAccountsSampled?: number;
}

export interface GdriveOwnershipEvidence {
  kind: 'gdrive';
  /** Drive API file owner (platform API key, public files) — null when no key. */
  ownerDisplayName: string | null;
  ownerEmail: string | null;
  extractedAuthors: string[];
}

/**
 * Medium (Research.md §Medium C1/C2). Medium exposes no email and no
 * cryptographic identity, so all three arms are name/handle/link heuristics —
 * which is exactly why the achievable ceiling here is the lowest of any source.
 */
export interface MediumOwnershipEvidence {
  kind: 'medium';
  /** Byline from the JSON payload / JSON-LD `author.name` / RSS `dc:creator`. */
  authorName: string | null;
  /** The `@handle` that owns the post. */
  authorHandle: string | null;
  /** Hatch username — the handle arm's comparison target. */
  hatchUsername: string | null;
  /** Anchors found in the article body. */
  outboundLinks: string[];
  /** The other URLs the author attached to this same work (github/figma/…). */
  claimedLinks: string[];
  /** LLM-extracted bylines from the article text (backup for the name arm). */
  extractedAuthors: string[];
}

/**
 * Dribbble (Research.md §Dribbble C1/C2, adapted). Dribbble puts `/shots/*`
 * behind an AWS WAF JS challenge, so the byline the research proposed reading
 * off the shot page is unreachable. The evidence is the designer's PROFILE
 * instead — and `shotListedOnProfile` is a strictly better signal than a
 * byline: anyone can paste a stranger's shot URL, but only the account that
 * published a shot has it in their own grid.
 */
export interface DribbbleOwnershipEvidence {
  kind: 'dribbble';
  /** Profile display name (`og:title`). */
  displayName: string | null;
  /** Canonical Dribbble handle, cased as `og:url` spells it. */
  username: string | null;
  /** Hatch username — the handle arm's comparison target. */
  hatchUsername: string | null;
  /** Was the claimed shot found in that profile's own shot grid? */
  shotListedOnProfile: boolean;
  /** LLM-extracted names from the shot text/bio (backup for the name arm). */
  extractedAuthors: string[];
}

export type OwnershipEvidence =
  | GithubOwnershipEvidence
  | GdriveOwnershipEvidence
  | MediumOwnershipEvidence
  | DribbbleOwnershipEvidence;

export interface OwnershipResult {
  /** 0..OWNERSHIP_CAP */
  score: number;
  /** Stable codes of arms that matched — feed strongSignals. */
  matched: string[];
  /** Stable codes of arms that did NOT match — feed weakSignals. */
  unmatched: string[];
}

// Weight tables (exported for golden specs / suggestions copy).
export const GITHUB_OWNERSHIP_WEIGHTS = {
  githubAccount: 0.3, // the connected GitHub account authored sampled commits
  emailMatch: 0.15, // Hatch email == commit author email OR owner public email
  nameMatch: 0.05, // fuzzy vs commit author names / owner display name
  majorityCommitter: 0.1, // matched author ≥50% of sampled commits
} as const;

export const GDRIVE_OWNERSHIP_WEIGHTS = {
  ownerEmail: 0.35, // Drive file owner email == Hatch email (strongest arm)
  ownerName: 0.25, // Drive file owner display name fuzzy-matches profile name
  bylineAuthor: 0.15, // byline in the exported text (weak backup)
} as const;

/**
 * Medium (Research.md §C2). The research proposes six arms totalling 0.70 —
 * three of which Vinden cannot honestly evaluate today: `publication_domain`
 * needs a claimed employer, `timing` needs a Wayback CDX client, and
 * `challenge_token` needs a challenge-code subsystem that does not exist yet.
 * Only the three implementable arms are scored, and they are deliberately
 * weighted to total 0.45 — Research §J's stated "≈0.4–0.5 without a challenge
 * token" ceiling. The remaining headroom to OWNERSHIP_CAP (0.6) is reserved
 * for the challenge arm, so adding it later strengthens reports rather than
 * re-scaling every existing one.
 */
export const MEDIUM_OWNERSHIP_WEIGHTS = {
  authorName: 0.2, // byline fuzzy-matches the Hatch profile name
  authorHandle: 0.15, // @handle matches the Hatch username (or name tokens)
  crossLinks: 0.1, // the article links to a source the user also claims here
} as const;

/**
 * Dribbble (Research.md §C2, re-derived). The research's five arms assumed a
 * readable shot page; two of them (`timing` via Wayback CDX,
 * `challenge_token`) need subsystems that do not exist, and
 * `external_links` had to be dropped outright — a live check showed the only
 * outbound links in server-rendered profile HTML are Dribbble's own footer
 * socials, so that arm could never match and would just add noise to every
 * report.
 *
 * In their place sits the arm the research could not have proposed, because it
 * assumed shot→author was trivially readable: `shotOnProfile`. It carries the
 * most weight because it is the only arm here an impostor cannot satisfy by
 * editing a text field — it closes §G's fraud vector #1 (pasting a stolen shot
 * URL) outright.
 *
 * Total is 0.45 — the same ceiling as Medium, and §J's "up to 0.6 only with
 * challenge". The 0.15 gap to OWNERSHIP_CAP is reserved for the §C3 challenge
 * token, which goes in the profile bio Vinden already reads.
 */
export const DRIBBBLE_OWNERSHIP_WEIGHTS = {
  shotOnProfile: 0.2, // the claimed shot is in the claimed profile's own grid
  displayName: 0.15, // profile display name fuzzy-matches the Hatch name
  username: 0.1, // Dribbble handle matches the Hatch username (or name tokens)
} as const;

export const NAME_MATCH_THRESHOLD = 0.8;

/**
 * lowercase + strip Latin diacritics + strip punctuation → whitespace tokens.
 * Letters, combining marks and digits of every script are kept, so names
 * written in Devanagari, Cyrillic, CJK and so on still match when both sides
 * use the same script (owner decision #2, option A). Names in different
 * scripts (a Latin and a Devanagari spelling of one name) are not
 * transliterated, so they still do not match.
 */
export function nameTokens(raw: string | null | undefined): string[] {
  if (!raw) return [];
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter(Boolean);
}

/**
 * Token-set ratio: |A∩B| / min(|A|,|B|). A subset match scores 1.0 (the
 * fuzzywuzzy token_set_ratio behavior the plan's ≥0.8 threshold assumes).
 */
export function tokenSetRatio(a: string | null | undefined, b: string | null | undefined): number {
  const ta = new Set(nameTokens(a));
  const tb = new Set(nameTokens(b));
  if (ta.size === 0 || tb.size === 0) return 0;
  let overlap = 0;
  for (const t of ta) if (tb.has(t)) overlap++;
  return overlap / Math.min(ta.size, tb.size);
}

function normalizeEmail(email: string | null | undefined): string {
  return (email ?? '').trim().toLowerCase();
}

export function matchOwnership(
  user: HatchUserIdentity,
  evidence: OwnershipEvidence,
): OwnershipResult {
  switch (evidence.kind) {
    case 'github':
      return matchGithub(user, evidence);
    case 'gdrive':
      return matchGdrive(user, evidence);
    case 'medium':
      return matchMedium(user, evidence);
    case 'dribbble':
      return matchDribbble(user, evidence);
  }
}

function matchGithub(user: HatchUserIdentity, ev: GithubOwnershipEvidence): OwnershipResult {
  const matched: string[] = [];
  const unmatched: string[] = [];
  let score = 0;

  const userEmail = normalizeEmail(user.email);

  // Account arm (+0.30): the connected GitHub login authored sampled commits.
  // Only checked when a login is known (submissions); legacy runs skip it.
  const login = (ev.connectedLogin ?? '').trim().toLowerCase();
  const account = login
    ? (ev.commitAccounts ?? []).find((a) => a.login.toLowerCase() === login)
    : undefined;
  if (account) {
    score += GITHUB_OWNERSHIP_WEIGHTS.githubAccount;
    matched.push('github_account');
  } else if (login) {
    unmatched.push('github_account');
    if ((ev.ownerLogin ?? '').toLowerCase() === login) {
      // Owning the repository is not authorship: a stranger's history can be
      // pushed into a new repository under your account.
      unmatched.push('github_owner_only');
    }
  }

  // Email arm (+0.15): commit author email or owner public email.
  const emailAuthor = userEmail
    ? ev.commitAuthors.find((a) => normalizeEmail(a.email) === userEmail)
    : undefined;
  const ownerEmailMatches = !!userEmail && normalizeEmail(ev.ownerPublicEmail) === userEmail;
  if (emailAuthor || ownerEmailMatches) {
    score += GITHUB_OWNERSHIP_WEIGHTS.emailMatch;
    matched.push('author_email');
  } else {
    unmatched.push('author_email');
  }

  // Name arm (+0.05): commit author names or the owner's public display name.
  const nameAuthor = ev.commitAuthors.find(
    (a) => tokenSetRatio(user.name, a.name) >= NAME_MATCH_THRESHOLD,
  );
  const ownerNameMatches = tokenSetRatio(user.name, ev.ownerDisplayName) >= NAME_MATCH_THRESHOLD;
  if (nameAuthor || ownerNameMatches) {
    score += GITHUB_OWNERSHIP_WEIGHTS.nameMatch;
    matched.push('author_name');
  } else {
    unmatched.push('author_name');
  }

  // Majority arm (+0.10): the matched author accounts for ≥50% of sampled
  // commits. The account match is preferred: it cannot be spoofed.
  const matchedAuthor = emailAuthor ?? nameAuthor;
  const accountMajority =
    !!account &&
    (ev.commitAccountsSampled ?? 0) > 0 &&
    account.commits / (ev.commitAccountsSampled ?? 1) >= 0.5;
  const authorMajority =
    !!matchedAuthor &&
    ev.commitCountSampled > 0 &&
    matchedAuthor.commits / ev.commitCountSampled >= 0.5;
  if (account ? accountMajority : authorMajority) {
    score += GITHUB_OWNERSHIP_WEIGHTS.majorityCommitter;
    matched.push('majority_committer');
  } else {
    unmatched.push('majority_committer');
  }

  return { score: Math.min(OWNERSHIP_CAP, round2(score)), matched, unmatched };
}

function matchGdrive(user: HatchUserIdentity, ev: GdriveOwnershipEvidence): OwnershipResult {
  const matched: string[] = [];
  const unmatched: string[] = [];
  let score = 0;

  // Owner-email arm (+0.35): the Drive file owner IS the Hatch user.
  const userEmail = normalizeEmail(user.email);
  if (userEmail && normalizeEmail(ev.ownerEmail) === userEmail) {
    score += GDRIVE_OWNERSHIP_WEIGHTS.ownerEmail;
    matched.push('drive_owner_email');
  } else {
    unmatched.push('drive_owner_email');
  }

  // Owner-name arm (+0.25).
  if (tokenSetRatio(user.name, ev.ownerDisplayName) >= NAME_MATCH_THRESHOLD) {
    score += GDRIVE_OWNERSHIP_WEIGHTS.ownerName;
    matched.push('drive_owner_name');
  } else {
    unmatched.push('drive_owner_name');
  }

  // Byline backup (+0.15) — the only arm available without an API key.
  const byline = ev.extractedAuthors.some(
    (a) => tokenSetRatio(user.name, a) >= NAME_MATCH_THRESHOLD,
  );
  if (byline) {
    score += GDRIVE_OWNERSHIP_WEIGHTS.bylineAuthor;
    matched.push('byline_author');
  } else {
    unmatched.push('byline_author');
  }

  return { score: Math.min(OWNERSHIP_CAP, round2(score)), matched, unmatched };
}

function matchMedium(user: HatchUserIdentity, ev: MediumOwnershipEvidence): OwnershipResult {
  const matched: string[] = [];
  const unmatched: string[] = [];
  let score = 0;

  // Byline arm (+0.20). The article's own extracted bylines back up the
  // platform byline — a post that signs off with the author's name in the body
  // counts even when the fetch channel lost the structured author field.
  const bylineMatches =
    tokenSetRatio(user.name, ev.authorName) >= NAME_MATCH_THRESHOLD ||
    ev.extractedAuthors.some((a) => tokenSetRatio(user.name, a) >= NAME_MATCH_THRESHOLD);
  if (bylineMatches) {
    score += MEDIUM_OWNERSHIP_WEIGHTS.authorName;
    matched.push('medium_author_name');
  } else {
    unmatched.push('medium_author_name');
  }

  // Handle arm (+0.15): the Medium @handle against the Hatch username first
  // (handles are usually the same string across platforms), then against the
  // profile name with separators stripped ("harsh-jha" vs "Harsh Jha").
  if (handleMatches(user, ev.authorHandle, ev.hatchUsername)) {
    score += MEDIUM_OWNERSHIP_WEIGHTS.authorHandle;
    matched.push('medium_author_handle');
  } else {
    unmatched.push('medium_author_handle');
  }

  // Cross-source arm (+0.10): the article body links to something the author
  // independently attached to this work. Forging it means controlling both the
  // Medium post and the linked artifact — the corroboration Research §G leans
  // on, since Medium alone cannot distinguish an author from a reposter.
  if (sharesLink(ev.outboundLinks, ev.claimedLinks)) {
    score += MEDIUM_OWNERSHIP_WEIGHTS.crossLinks;
    matched.push('medium_cross_links');
  } else {
    unmatched.push('medium_cross_links');
  }

  return { score: Math.min(OWNERSHIP_CAP, round2(score)), matched, unmatched };
}

function matchDribbble(user: HatchUserIdentity, ev: DribbbleOwnershipEvidence): OwnershipResult {
  const matched: string[] = [];
  const unmatched: string[] = [];
  let score = 0;

  // Shot-on-profile arm (+0.20) — the one that actually binds the work to the
  // account. Everything else here says "this Dribbble profile looks like you";
  // only this says "and that shot is published under it".
  if (ev.shotListedOnProfile) {
    score += DRIBBBLE_OWNERSHIP_WEIGHTS.shotOnProfile;
    matched.push('dribbble_shot_on_profile');
  } else {
    unmatched.push('dribbble_shot_on_profile');
  }

  // Display-name arm (+0.15). Falls back to names the LLM read out of the shot
  // text/bio, so a profile that signs its work still counts when `og:title` is
  // a studio name rather than a person's.
  const nameMatches =
    tokenSetRatio(user.name, ev.displayName) >= NAME_MATCH_THRESHOLD ||
    ev.extractedAuthors.some((a) => tokenSetRatio(user.name, a) >= NAME_MATCH_THRESHOLD);
  if (nameMatches) {
    score += DRIBBBLE_OWNERSHIP_WEIGHTS.displayName;
    matched.push('dribbble_author_name');
  } else {
    unmatched.push('dribbble_author_name');
  }

  // Handle arm (+0.10) — same comparison as Medium's.
  if (handleMatches(user, ev.username, ev.hatchUsername)) {
    score += DRIBBBLE_OWNERSHIP_WEIGHTS.username;
    matched.push('dribbble_author_username');
  } else {
    unmatched.push('dribbble_author_username');
  }

  return { score: Math.min(OWNERSHIP_CAP, round2(score)), matched, unmatched };
}

/**
 * A platform handle against the Hatch identity: the username first (handles
 * are usually the same string across platforms), then the profile name with
 * separators stripped ("harsh-jha" vs "Harsh Jha"). Shared by every
 * handle-bearing source.
 */
function handleMatches(
  user: HatchUserIdentity,
  platformHandle: string | null,
  hatchUsername: string | null,
): boolean {
  const handle = (platformHandle ?? '').trim().toLowerCase();
  const username = (hatchUsername ?? '').trim().toLowerCase();
  if (!handle) return false;
  return (
    handle === username ||
    tokenSetRatio(user.name, handle.replace(/[-_.]+/g, ' ')) >= NAME_MATCH_THRESHOLD
  );
}

/**
 * Host + path-prefix overlap between two URL lists. Compared on host and first
 * two path segments so `github.com/me/repo/tree/main` still matches
 * `github.com/me/repo` — trailing paths differ constantly and are noise.
 */
export function sharesLink(a: string[], b: string[]): boolean {
  const keys = new Set(a.map(linkKey).filter(Boolean));
  return b.map(linkKey).some((k) => !!k && keys.has(k));
}

function linkKey(raw: string): string {
  try {
    const u = new URL(raw.trim());
    const host = u.hostname.toLowerCase().replace(/^www\./, '');
    const segments = u.pathname.split('/').filter(Boolean).slice(0, 2);
    return [host, ...segments].join('/').toLowerCase();
  } catch {
    return '';
  }
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}
