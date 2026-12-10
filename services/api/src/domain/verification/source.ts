import { Prisma } from '@prisma/client';

export interface VerificationSource {
  type: 'github' | 'pdf' | 'pptx' | 'gdoc' | 'gslides' | 'medium' | 'dribbble';
  ref: string;
}

/**
 * medium.com article URLs (Research.md §Medium B). Mirrors the sidecar's
 * `medium_adapter._USER_POST_RE` family, kept in sync so a URL this accepts is
 * one the pipeline can actually fetch. A *custom domain* Medium publication is
 * deliberately excluded — Research classifies those as generic live websites.
 */
const MEDIUM_URL_RE =
  /^https?:\/\/(?:(?:www\.)?medium\.com\/@?[A-Za-z0-9_.-]+\/[^/?#]+|[A-Za-z0-9-]+\.medium\.com\/[^/?#]+)/;

export function isMediumUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  const trimmed = url.trim();
  if (!MEDIUM_URL_RE.test(trimmed)) return false;
  // `medium.com/<reserved>/<x>` is a feed/tag/system path, not an article.
  const reserved =
    /^https?:\/\/(?:www\.)?medium\.com\/(feed|tag|tags|m|me|search|about|topics|_)\//;
  return !reserved.test(trimmed);
}

/**
 * dribbble.com shot URLs (Research.md §Dribbble B). Mirrors the sidecar's
 * `dribbble_adapter._SHOT_URL_RE`. The numeric id identifies the shot; the
 * title slug after it is optional.
 */
const DRIBBBLE_SHOT_RE =
  /^https?:\/\/(?:www\.)?dribbble\.com\/shots\/\d+(?:-[^/?#]*)?\/?(?:[?#].*)?$/;

/** Dribbble profile URLs — `dribbble.com/{username}`, optionally `/about`. */
const DRIBBBLE_PROFILE_RE =
  /^https?:\/\/(?:www\.)?dribbble\.com\/([A-Za-z0-9_.-]+)(?:\/about)?\/?(?:[?#].*)?$/;

/** First path segments Dribbble reserves for system routes, not usernames. */
const DRIBBBLE_RESERVED = new Set([
  'shots',
  'search',
  'tags',
  'jobs',
  'designers',
  'teams',
  'stories',
  'blog',
  'about',
  'pro',
  'resources',
  'learn',
  'hiring',
  'signup',
  'session',
  'sessions',
  'account',
  'settings',
  'following',
  'followers',
  'goods',
  'marketplace',
  'playbooks',
  'courses',
  'talent',
  'advertise',
  'colors',
  'uploads',
  'messages',
  'sitemap',
]);

export function isDribbbleShotUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  return DRIBBBLE_SHOT_RE.test(url.trim());
}

export function isDribbbleProfileUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  const m = DRIBBBLE_PROFILE_RE.exec(url.trim());
  if (!m) return false;
  return !DRIBBBLE_RESERVED.has(m[1].toLowerCase());
}

/** docs.google.com/document|presentation/d/<id> → gdoc | gslides. */
export function classifyDocsUrl(url: string | null): 'gdoc' | 'gslides' | null {
  if (!url) return null;
  const m = /^https?:\/\/docs\.google\.com\/(document|presentation)\/d\/[A-Za-z0-9_-]{10,}/.exec(
    url.trim(),
  );
  if (!m) return null;
  return m[1] === 'document' ? 'gdoc' : 'gslides';
}

/** Links to the work's source fields, in priority order (§0-10). */
export interface SourceLinks {
  githubUrl: string | null;
  docsUrl: string | null;
  mediumUrl?: string | null;
  dribbbleUrl?: string | null;
  dribbbleProfileUrl?: string | null;
}

/**
 * §0-10 source selection, shared by the manual trigger (VerificationService)
 * and the auto-verify-on-publish path (VerificationWorker). Priority:
 * `githubUrl` → `mediumUrl` → `dribbbleUrl` → `docsUrl` (Google Docs/Slides)
 * → null (no verifiable source).
 *
 * Uploaded PDF/PPTX files are no longer a verification source (retired 8 Dec
 * 2026): new work is verified from GitHub or a link. Reports already produced
 * from a file stay readable; the worker still finishes a file run that was in
 * flight when this shipped.
 *
 * Medium and Dribbble sit above Google Docs because both carry public
 * authorship evidence (byline/@handle/timestamps, or the owning profile's shot
 * grid) that an anonymously exported Doc does not — but below GitHub, whose
 * commit-email arm is the strongest ownership signal Vinden has. Medium
 * outranks Dribbble because a full article is far more scoreable than a title
 * and a tag bag.
 *
 * Dribbble needs BOTH the shot and the profile: the shot page is WAF-blocked,
 * so without the profile there is nothing to read and nothing to tie the shot
 * to a person. A lone shot link is therefore not a source at all, and the
 * selection falls through to whatever comes next.
 */
export function selectVerificationSource(links: SourceLinks): VerificationSource | null {
  if (links.githubUrl) return { type: 'github', ref: links.githubUrl };

  if (isMediumUrl(links.mediumUrl)) {
    return { type: 'medium', ref: (links.mediumUrl as string).trim() };
  }

  if (isDribbbleShotUrl(links.dribbbleUrl) && isDribbbleProfileUrl(links.dribbbleProfileUrl)) {
    // `ref` is the shot — the thing being verified. The profile is read back
    // from the portfolio at call time (VerificationWorker.dribbbleProfileUrl).
    return { type: 'dribbble', ref: (links.dribbbleUrl as string).trim() };
  }

  const docsKind = classifyDocsUrl(links.docsUrl);
  if (docsKind && links.docsUrl) return { type: docsKind, ref: links.docsUrl };

  return null;
}

/**
 * Serialise run starts for one work: take a per-post advisory lock inside the
 * caller's transaction and re-read the run, so two requests at once cannot both
 * start a paid run, and a request racing a finishing run cannot reset a final
 * one-time result. Returns why a new run must not start, or null to go ahead.
 */
export async function claimVerificationRun(
  tx: Pick<Prisma.TransactionClient, '$executeRaw' | 'workVerification' | 'workSubmission'>,
  postId: string,
): Promise<'in_progress' | 'already_verified' | null> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`verification:${postId}`}, 0))`;
  const current = await tx.workVerification.findUnique({
    where: { postId },
    select: { status: true },
  });
  if (current?.status === 'processing') return 'in_progress';
  if (current?.status === 'completed' || current?.status === 'unverifiable') {
    const submitted = await tx.workSubmission.findUnique({
      where: { postId },
      select: { postId: true },
    });
    if (submitted) return 'already_verified';
  }
  return null;
}

/**
 * Upsert the `processing` row for a new verification run, wiping every field
 * of a previous report (re-verify resets to a clean slate). Shared by the
 * manual trigger and the auto-verify-on-publish path.
 */
export async function startVerificationRun(
  // A client or a transaction: callers that also record the follow-up event do
  // both in ONE transaction so a crash cannot leave a `processing` row with no
  // `work.verification.requested` event behind it.
  prisma: Pick<Prisma.TransactionClient, 'workVerification'>,
  postId: string,
  source: VerificationSource,
) {
  return prisma.workVerification.upsert({
    where: { postId },
    create: {
      postId,
      status: 'processing',
      sourceType: source.type,
      sourceRef: source.ref,
    },
    update: {
      status: 'processing',
      sourceType: source.type,
      sourceRef: source.ref,
      confidence: null,
      workScore: null,
      scoreComponents: Prisma.DbNull,
      strongSignals: Prisma.DbNull,
      weakSignals: Prisma.DbNull,
      concerns: Prisma.DbNull,
      detectedSkills: [],
      skillScores: Prisma.DbNull,
      stepOutputs: Prisma.DbNull,
      failureReason: null,
      requestedAt: new Date(),
      completedAt: null,
    },
  });
}
