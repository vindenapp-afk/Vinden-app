/**
 * Work — the work/portfolio feed + engagement (vouch, view) wired to src/modules/works.
 * A "work" is a portfolio post (postType 'work'); cards surface **vouches** (skill endorsements)
 * and views rather than likes. Covers aren't shown yet (DTO carries a `coverMediaId` with no URL).
 *   GET /works/feed?scope=…&sort=… · POST/DELETE /works/:postId/vouches · POST /works/:postId/view
 */
import { useCallback } from 'react';
import { useApiClient } from './api';

export type WorkScope = 'discover' | 'following' | 'communities';
export type WorkSort = 'recommended' | 'newest' | 'most_vouched';

export const WORK_SORTS: { key: WorkSort; label: string }[] = [
  { key: 'recommended', label: 'Recommended' },
  { key: 'newest', label: 'Newest' },
  { key: 'most_vouched', label: 'Most vouched' },
];

export const WORK_TYPES = ['case_study', 'research', 'code', 'marketing', 'other'] as const;
export type WorkType = (typeof WORK_TYPES)[number];
export const WORK_TYPE_LABELS: Record<WorkType, string> = {
  case_study: 'Case Study',
  research: 'Research',
  code: 'Code',
  marketing: 'Marketing',
  other: 'Other',
};

/** Mirrors WORK_VIEW_SOURCES / WORK_LINK_TYPES — both are required enums on their endpoints. */
export const WORK_VIEW_SOURCES = ['feed', 'profile', 'community', 'search', 'direct'] as const;
export type WorkViewSource = (typeof WORK_VIEW_SOURCES)[number];
export const WORK_LINK_TYPES = ['github', 'figma', 'youtube'] as const;
export type WorkLinkType = (typeof WORK_LINK_TYPES)[number];

export const WORK_INTENT_TYPES = ['showcasing', 'collaborators', 'opportunities', 'feedback', 'beta_testers', 'investors', 'hiring'] as const;
export type WorkIntentType = (typeof WORK_INTENT_TYPES)[number];
export const WORK_INTENT_LABELS: Record<WorkIntentType, string> = {
  showcasing: 'Showcasing',
  collaborators: 'Looking for collaborators',
  opportunities: 'Open to opportunities',
  feedback: 'Seeking feedback',
  beta_testers: 'Want beta testers',
  investors: 'Seeking investors',
  hiring: 'Hiring',
};

export type ApiWorkAuthor = {
  id: string;
  username: string | null;
  firstName: string | null;
  lastName: string | null;
  avatarUrl: string | null;
  headline: string | null;
  isVerified: boolean;
};

export type ApiWorkIntent = { intentType: string; detail: string | null; status: string };

/**
 * Publish state of a work post. Pressing "Publish" does NOT make a work public:
 * it enters `pending_verification`, where only its author can see it, and the
 * backend's verification pipeline flips it to `published` once the report
 * clears the confidence bar. A failed or weak run leaves it pending so the
 * author can fix the work and re-submit. `draft` never left the editor.
 */
export type WorkPostStatus = 'published' | 'pending_verification' | 'draft' | 'scheduled';

export type ApiWorkItem = {
  id: string;
  postType: 'work';
  /** Only the author's own feeds ever carry a non-'published' value. */
  status?: WorkPostStatus;
  author: ApiWorkAuthor;
  title: string;
  summary: string | null;
  workType: string | null;
  coverMediaId: string | null;
  communityId: string | null;
  workMeta: {
    skills: string[];
    intents: ApiWorkIntent[];
    vouchCount: number;
    viewCount: number;
    myVouchedSkills: string[];
    verification?: { confidence: number; workScore: number } | null;
  };
  counts: { comment: number };
  createdAt: string;
};

export type WorkFeedResponse = { items: ApiWorkItem[]; nextCursor?: string; fallback?: boolean; isEmpty?: boolean };

export type WorkIntentVM = { label: string; active: boolean };

export type WorkCardVM = {
  id: string;
  authorUsername?: string;
  authorName: string;
  authorRole: string;
  authorAvatar?: string;
  verified: boolean;
  title: string;
  typeLabel: string;
  dateLabel: string;
  summary: string;
  skills: string[];
  intents: WorkIntentVM[];
  vouchCount: number;
  viewCount: number;
  commentCount: number;
  myVouchedSkills: string[];
  accent: 'success' | 'error' | 'warning' | 'accent';
  workVerified: boolean;
  workScore: number | null;
  /** True while the work is awaiting/failing verification — author-only sight. */
  awaitingVerification: boolean;
};

const ACCENTS: WorkCardVM['accent'][] = ['success', 'error', 'warning', 'accent'];
function accentFor(id: string): WorkCardVM['accent'] {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return ACCENTS[h % ACCENTS.length];
}

function authorName(a: ApiWorkAuthor): string {
  const full = [a.firstName, a.lastName].filter(Boolean).join(' ').trim();
  return full || a.username || 'Someone';
}

export function titleCase(s: string): string {
  return s.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

function monthYear(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString(undefined, { month: 'short', year: 'numeric' });
}

/** Compact vouch/view counts — 1200 → "1.2K". */
export function formatWorkCount(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1).replace(/\.0$/, '')}K`;
  return String(n);
}

export function mapWorkCard(w: ApiWorkItem): WorkCardVM {
  return {
    id: w.id,
    authorUsername: w.author?.username ?? undefined,
    authorName: authorName(w.author),
    authorRole: w.author.headline ?? '',
    authorAvatar: w.author.avatarUrl ?? undefined,
    verified: w.author.isVerified,
    title: w.title,
    typeLabel: w.workType ? titleCase(w.workType) : 'Project',
    dateLabel: monthYear(w.createdAt),
    summary: w.summary ?? '',
    skills: w.workMeta.skills ?? [],
    intents: (w.workMeta.intents ?? []).map((i) => ({
      label: i.detail?.trim() || titleCase(i.intentType),
      active: i.status === 'active' || i.status === 'open',
    })),
    vouchCount: w.workMeta.vouchCount,
    viewCount: w.workMeta.viewCount,
    commentCount: w.counts?.comment ?? 0,
    myVouchedSkills: w.workMeta.myVouchedSkills ?? [],
    accent: accentFor(w.id),
    workVerified: !!w.workMeta.verification,
    workScore: w.workMeta.verification?.workScore ?? null,
    awaitingVerification: w.status === 'pending_verification',
  };
}

// ---- detail / create / analytics / reputation --------------------------------------------

export type ApiWorkBlock = { ordinal: number; blockType: string; contentText: string | null; mediaId: string | null; meta: unknown };

export type ApiWorkDetail = {
  id: string;
  status?: WorkPostStatus;
  author: ApiWorkAuthor;
  title: string;
  shortDescription: string | null;
  workType: string | null;
  coverMediaId: string | null;
  githubUrl: string | null;
  figmaUrl: string | null;
  youtubeUrl: string | null;
  docsUrl: string | null;
  mediumUrl: string | null;
  dribbbleUrl: string | null;
  dribbbleProfileUrl: string | null;
  blocks: ApiWorkBlock[];
  skills: string[];
  intents: { id: string; intentType: string; detail: string | null; status: string }[];
  vouchCount: number;
  viewCount: number;
  counts: { comment: number };
  isSaved?: boolean;
  createdAt: string;
};

export type WorkDetailVM = WorkCardVM & {
  links: { label: string; url: string }[];
  blocks: { key: string; kind: 'text' | 'media'; text: string }[];
  isSaved: boolean;
};

/** One body block of the portfolio editor; the server replaces the whole ordered set on save. */
export type PortfolioBlock = {
  ordinal: number;
  blockType: 'heading' | 'paragraph' | 'list' | 'link' | 'image' | 'code' | 'file';
  contentText?: string;
  mediaId?: string;
};

// Mirrors ai-service's gdrive_adapter.py `_GDRIVE_URL_RE` — kept in sync so a
// URL this treats as a recognized Docs/Slides link is one the verification
// pipeline would also recognize.
const GDRIVE_URL_RE = /^https?:\/\/docs\.google\.com\/(document|presentation)\/d\/([A-Za-z0-9_-]{10,})(?:\/.*)?$/;

export function classifyGoogleDocsUrl(
  url: string,
): { kind: 'document' | 'presentation'; fileId: string } | null {
  const m = GDRIVE_URL_RE.exec(url.trim());
  if (!m) return null;
  return { kind: m[1] as 'document' | 'presentation', fileId: m[2] };
}

/**
 * Client-side accessibility probe for a Google Docs/Slides link — same anonymous
 * export endpoint the backend's ai-service uses (gdrive_adapter.py): a private
 * file serves an HTML sign-in interstitial instead of a PDF. Checking this at
 * publish time gives a "quick exit" instead of the user only finding out the
 * link was private minutes later via the async verification report.
 *
 * Returns `false` only when we're confident it's private; `true`/`null`
 * (not a recognized URL, or the probe itself failed) never blocks — a network
 * hiccup on our end must not stop a legitimate publish.
 */
/**
 * Mirrors the backend's `isMediumUrl` (src/lib/verification/source.ts) and the
 * sidecar's `medium_adapter` URL grammar — kept in sync so a link this accepts
 * is one the verification pipeline can actually fetch.
 *
 * A Medium publication on a CUSTOM domain (blog.example.com/post) is rejected
 * on purpose: those are generic websites, a different adapter entirely.
 */
const MEDIUM_URL_RE =
  /^https?:\/\/(?:(?:www\.)?medium\.com\/@?[A-Za-z0-9_.-]+\/[^/?#]+|[A-Za-z0-9-]+\.medium\.com\/[^/?#]+)/;
const MEDIUM_RESERVED_RE =
  /^https?:\/\/(?:www\.)?medium\.com\/(feed|tag|tags|m|me|search|about|topics|_)\//;

export function isMediumArticleUrl(url: string): boolean {
  const v = (url ?? '').trim();
  return MEDIUM_URL_RE.test(v) && !MEDIUM_RESERVED_RE.test(v);
}

/**
 * Mirrors the backend's `isDribbbleShotUrl` / `isDribbbleProfileUrl`
 * (src/lib/verification/source.ts). Dribbble verification needs BOTH: the shot
 * page is blocked to automated readers, so the owning profile's shot grid is
 * what proves the shot belongs to the author.
 */
const DRIBBBLE_SHOT_RE = /^https?:\/\/(?:www\.)?dribbble\.com\/shots\/\d+(?:-[^/?#]*)?\/?(?:[?#].*)?$/;
const DRIBBBLE_PROFILE_RE =
  /^https?:\/\/(?:www\.)?dribbble\.com\/([A-Za-z0-9_.-]+)(?:\/about)?\/?(?:[?#].*)?$/;
const DRIBBBLE_RESERVED = new Set([
  'shots', 'search', 'tags', 'jobs', 'designers', 'teams', 'stories', 'blog',
  'about', 'pro', 'resources', 'learn', 'hiring', 'signup', 'session',
  'sessions', 'account', 'settings', 'following', 'followers', 'goods',
  'marketplace', 'playbooks', 'courses', 'talent', 'advertise', 'colors',
  'uploads', 'messages', 'sitemap',
]);

export function isDribbbleShotUrl(url: string): boolean {
  return DRIBBBLE_SHOT_RE.test((url ?? '').trim());
}

export function isDribbbleProfileUrl(url: string): boolean {
  const m = DRIBBBLE_PROFILE_RE.exec((url ?? '').trim());
  return !!m && !DRIBBBLE_RESERVED.has(m[1].toLowerCase());
}

export async function isGoogleDocsUrlPublic(url: string): Promise<boolean | null> {
  const parsed = classifyGoogleDocsUrl(url);
  if (!parsed) return null;
  try {
    const exportUrl = `https://docs.google.com/${parsed.kind}/d/${parsed.fileId}/export?format=pdf`;
    const res = await fetch(exportUrl);
    const contentType = res.headers.get('content-type') || '';
    return contentType.includes('pdf');
  } catch {
    return null;
  }
}

export type CreatePortfolioBody = {
  title: string;
  shortDescription?: string;
  workType: WorkType;
  visibility?: 'everyone' | 'connections' | 'only_me';
  status?: 'published' | 'draft';
  selfProject?: boolean;
  githubUrl?: string;
  figmaUrl?: string;
  youtubeUrl?: string;
  docsUrl?: string;
  mediumUrl?: string;
  dribbbleUrl?: string;
  dribbbleProfileUrl?: string;
  skills?: string[];
  intents?: { intentType: WorkIntentType; detail?: string }[];
  blocks?: PortfolioBlock[];
};

export type VouchItem = { id: string; skill: string; note: string | null; createdAt: string; voucher: ApiWorkAuthor };
export type VouchReceived = { skill: string; vouchCount: number; voucherCount: number };
export type MyWorkAnalytics = {
  viewsThisWeek: number;
  viewsThisMonth: number;
  recruiterViewsThisWeek?: number;
  recruiterViewsThisMonth?: number;
  trendingSkill?: string | null;
};

/** GET /works/:postId/analytics — owner-only. uniqueViews/recruiterViews are
 *  "as of yesterday" (they come from the nightly rollup, not live counters). */
export type WorkAnalytics = {
  totals: {
    views: number;
    vouchCount: number;
    commentCount: number;
    linkClicks: number;
    uniqueViews: number;
    recruiterViews: number;
    vouchesBySkill: { skill: string; count: number }[];
  };
  daily: {
    statDate: string;
    views: number;
    uniqueViews: number;
    recruiterViews: number;
    linkClicks: number;
    vouchesGained: number;
    commentsGained: number;
  }[];
};

export type WorkShare = {
  communityId: string;
  communityName?: string | null;
  sharedAt?: string;
};

export type VerificationSignal = { code: string; message: string };

export type VerificationSkillEvidence = {
  skill: string;
  evidenceBacked: boolean;
  score?: number;
};

export type VerificationReport = {
  postId: string;
  status: 'processing' | 'completed' | 'failed' | 'unverifiable';
  verified: boolean;
  /** Whether the work is actually live. Only a passing report publishes it. */
  published?: boolean;
  generatedAt: string | null;
  stale: boolean;
  reportVersion?: string;
  confidence?: number | null;
  workScore?: number | null;
  scoreComponents?: Record<string, number> | null;
  strongSignals?: VerificationSignal[];
  skills?: VerificationSkillEvidence[];
  // Owner-only fields:
  sourceType?: string | null;
  sourceRef?: string | null;
  weakSignals?: VerificationSignal[];
  concerns?: VerificationSignal[];
  failureReason?: string | null;
  improvementSuggestions?: string[];
  suggestedSkills?: string[];
};

/**
 * Owner-facing copy for the publish gate. A work only becomes public once its
 * verification report passes, so the author needs to know which of the four
 * "not live yet" situations they're in and what to do about it.
 *
 * `reason` is the backend's `failureReason` code; the messages mirror the ones
 * the verification pipeline can produce.
 */
export function publishGateCopy(report: VerificationReport | null): {
  tone: 'pending' | 'blocked';
  title: string;
  body: string;
  canRetry: boolean;
} | null {
  if (!report || report.published || report.verified) return null;
  if (report.status === 'processing') {
    return {
      tone: 'pending',
      title: 'Checking your work',
      body: 'Only you can see this while we verify it. This usually takes a few minutes — we’ll notify you when it’s live.',
      canRetry: false,
    };
  }
  if (report.status === 'unverifiable') {
    const noSource = report.failureReason === 'no_verifiable_source';
    // Medium blocks datacenter traffic hard, so "couldn't read it" there is
    // usually transient or a privacy setting — worth its own copy.
    if (report.failureReason?.startsWith('medium_') || report.failureReason === 'invalid_medium_url') {
      return {
        tone: 'blocked',
        title: 'We couldn’t read your Medium article',
        body:
          report.failureReason === 'invalid_medium_url'
            ? 'That link isn’t a Medium article URL. Use medium.com/@you/your-post or you.medium.com/your-post.'
            : 'Medium didn’t serve the post — check it’s published and publicly visible, then try again in a few minutes.',
        canRetry: true,
      };
    }
    // Dribbble fails for a very specific reason — the PROFILE couldn't be read
    // (the shot page is never read; it's WAF-blocked by design).
    if (report.failureReason?.startsWith('dribbble_') || report.failureReason === 'invalid_dribbble_url') {
      const badShot = report.failureReason === 'invalid_dribbble_url';
      const missingProfile =
        report.failureReason === 'dribbble_profile_missing' ||
        report.failureReason === 'invalid_dribbble_profile_url';
      return {
        tone: 'blocked',
        title: badShot
          ? 'That’s not a Dribbble shot link'
          : missingProfile
            ? 'We need your Dribbble profile'
            : 'We couldn’t read your Dribbble profile',
        body: badShot
          ? 'Use the link to the shot itself, e.g. dribbble.com/shots/1234567-My-Design.'
          : missingProfile
            ? 'Add your Dribbble profile URL (dribbble.com/yourhandle) — we confirm the shot is yours by finding it on your profile.'
            : 'Dribbble didn’t serve your profile page — check the handle is right and the profile is public, then try again.',
        canRetry: true,
      };
    }
    return {
      tone: 'blocked',
      title: noSource ? 'Nothing to verify yet' : 'We couldn’t read your source',
      body: noSource
        ? 'Add a GitHub repo, a Medium article, a Dribbble shot, a public Google Docs/Slides link, or attach a PDF/PPTX — then save to publish.'
        : 'Your linked source couldn’t be read. Check it’s public and still exists, then save to try again.',
      canRetry: true,
    };
  }
  if (report.status === 'failed') {
    return {
      tone: 'blocked',
      title: 'Verification didn’t finish',
      body: 'Something went wrong on our side. Try verifying again — your work stays private until it passes.',
      canRetry: true,
    };
  }
  // completed but below the confidence bar
  return {
    tone: 'blocked',
    title: 'Not enough evidence to publish',
    body: 'We couldn’t confirm this work is yours or substantial enough. Strengthen the source below and save to re-verify.',
    canRetry: true,
  };
}

export function mapWorkDetail(w: ApiWorkDetail): WorkDetailVM {
  const base = mapWorkCard({
    id: w.id,
    postType: 'work',
    status: w.status,
    author: w.author,
    title: w.title,
    summary: w.shortDescription,
    workType: w.workType,
    coverMediaId: w.coverMediaId,
    communityId: null,
    workMeta: { skills: w.skills, intents: w.intents, vouchCount: w.vouchCount, viewCount: w.viewCount, myVouchedSkills: [] },
    counts: w.counts,
    createdAt: w.createdAt,
  });
  const links = [
    w.githubUrl ? { label: 'GitHub', url: w.githubUrl } : null,
    w.figmaUrl ? { label: 'Figma', url: w.figmaUrl } : null,
    w.youtubeUrl ? { label: 'YouTube', url: w.youtubeUrl } : null,
    w.docsUrl ? { label: 'Docs', url: w.docsUrl } : null,
    w.mediumUrl ? { label: 'Medium', url: w.mediumUrl } : null,
    w.dribbbleUrl ? { label: 'Dribbble', url: w.dribbbleUrl } : null,
  ].filter((l): l is { label: string; url: string } => !!l);
  return {
    ...base,
    links,
    blocks: w.blocks
      .filter((b) => (b.contentText ?? '').trim().length > 0 || b.mediaId)
      .map((b) => ({ key: `${b.ordinal}`, kind: b.mediaId ? 'media' : 'text', text: b.contentText ?? '' })),
    isSaved: !!w.isSaved,
  };
}

/** Map a loose feed/saved item (profile feed or saved list) to a work card, with safe fallbacks. */
export function mapLooseWork(item: {
  id: string;
  status?: string | null;
  author: ApiWorkAuthor;
  title?: string | null;
  summary?: string | null;
  contentText?: string | null;
  workType?: string | null;
  coverMediaId?: string | null;
  communityId?: string | null;
  workMeta?: ApiWorkItem['workMeta'];
  counts?: { comment?: number };
  createdAt?: string;
}): WorkCardVM {
  return mapWorkCard({
    id: item.id,
    postType: 'work',
    status: (item.status as WorkPostStatus) ?? undefined,
    author: item.author,
    title: item.title || 'Untitled work',
    summary: item.summary ?? item.contentText ?? null,
    workType: item.workType ?? null,
    coverMediaId: item.coverMediaId ?? null,
    communityId: item.communityId ?? null,
    workMeta: item.workMeta ?? { skills: [], intents: [], vouchCount: 0, viewCount: 0, myVouchedSkills: [] },
    counts: { comment: item.counts?.comment ?? 0 },
    createdAt: item.createdAt ?? new Date().toISOString(),
  });
}

export function useWorks() {
  const { get, post, put, patch, delete: del } = useApiClient();

  const feed = useCallback(
    (params: { scope: WorkScope; sort: WorkSort }): Promise<WorkFeedResponse> =>
      get(`/works/feed?scope=${params.scope}&sort=${params.sort}`),
    [get],
  );
  const vouchSkill = useCallback(
    (postId: string, skill: string, note?: string): Promise<unknown> =>
      post(`/works/${postId}/vouches`, note ? { skill, note } : { skill }),
    [post],
  );
  const unvouchSkill = useCallback(
    (postId: string, skill: string): Promise<unknown> => del(`/works/${postId}/vouches/${encodeURIComponent(skill)}`),
    [del],
  );
  const listVouches = useCallback(
    (postId: string): Promise<{ items: VouchItem[]; nextCursor?: string }> => get(`/works/${postId}/vouches`),
    [get],
  );
  /**
   * `source` is REQUIRED by recordViewSchema — posting an empty body 422s, which
   * (being fire-and-forget) silently drops every view and freezes viewCount at 0.
   */
  const recordView = useCallback(
    (postId: string, source: WorkViewSource = 'feed'): Promise<unknown> => post(`/works/${postId}/view`, { source }),
    [post],
  );
  /** Outbound project-link click — feeds the recommended feed's ranking signal. */
  const recordLinkClick = useCallback(
    (postId: string, linkType: WorkLinkType): Promise<unknown> => post(`/works/${postId}/link-click`, { linkType }),
    [post],
  );
  const getWork = useCallback((postId: string): Promise<ApiWorkDetail> => get(`/portfolios/${postId}`), [get]);
  const createWork = useCallback(
    (body: CreatePortfolioBody): Promise<{ postId?: string; id?: string }> => post('/portfolios', body),
    [post],
  );
  const shareToCommunities = useCallback(
    (postId: string, communityIds: string[]): Promise<unknown> => post(`/works/${postId}/share`, { communityIds }),
    [post],
  );
  const toggleSave = useCallback((postId: string): Promise<{ saved: boolean }> => post(`/posts/${postId}/save`), [post]);
  const myAnalytics = useCallback((): Promise<MyWorkAnalytics> => get('/me/work-analytics'), [get]);
  const vouchesReceived = useCallback(
    (userId: string): Promise<VouchReceived[]> => get(`/users/${userId}/vouches-received`),
    [get],
  );
  /** The signed-in user, via the routing-decision endpoint (there is no bare `/me`). */
  const getMe = useCallback(
    async (): Promise<{ id?: string; username?: string | null }> => {
      const res: { user?: { id?: string; username?: string | null } } = await get('/auth/me');
      return res.user ?? {};
    },
    [get],
  );
  const userPosts = useCallback(
    (username: string): Promise<{ items: unknown[] }> => get(`/profiles/${username}/posts`),
    [get],
  );
  const savedPosts = useCallback((): Promise<{ posts: unknown[] }> => get('/posts/saved'), [get]);

  // ---- Owner controls (Stage 9 WS4) ---------------------------------------
  // Skills and intents are REPLACE-SETS: the PUT body is the complete list, and
  // removing an intent is how it gets closed. Skills also feed Vinden — the
  // verifier reconciles the claimed set against what it detects in the artifacts.
  const putSkills = useCallback(
    (postId: string, skills: string[]): Promise<unknown> => put(`/works/${postId}/skills`, { skills }),
    [put],
  );
  const putIntents = useCallback(
    (postId: string, intents: { intentType: WorkIntentType; detail?: string }[]): Promise<unknown> =>
      put(`/works/${postId}/intents`, { intents }),
    [put],
  );
  /** Flip one intent open ⇄ filled without touching the rest of the set. */
  const setIntentStatus = useCallback(
    (postId: string, intentId: string, status: 'open' | 'filled'): Promise<unknown> =>
      patch(`/works/${postId}/intents/${intentId}`, { status }),
    [patch],
  );
  const listShares = useCallback(
    (postId: string): Promise<{ shares: WorkShare[] }> => get(`/works/${postId}/shares`),
    [get],
  );
  const unshare = useCallback(
    (postId: string, communityId: string): Promise<unknown> => del(`/works/${postId}/share/${communityId}`),
    [del],
  );
  /** Owner-only per-work dashboard (403 for anyone else). */
  const workAnalytics = useCallback(
    (postId: string): Promise<WorkAnalytics> => get(`/works/${postId}/analytics`),
    [get],
  );
  /**
   * PATCH /portfolios/:id revalidates the *create* schema, so the caller must send
   * the whole work back — a sparse patch 422s on the missing required fields.
   */
  const updateWork = useCallback(
    (postId: string, body: CreatePortfolioBody): Promise<unknown> => patch(`/portfolios/${postId}`, body),
    [patch],
  );

  // ---- Verification (Vinden WS6) -------------------------------------------
  const requestVerification = useCallback(
    (postId: string): Promise<{ postId: string; status: string; sourceType: string; requestedAt: string }> =>
      post(`/works/${postId}/verification`),
    [post],
  );
  const getVerification = useCallback(
    (postId: string): Promise<VerificationReport> => get(`/works/${postId}/verification`),
    [get],
  );

  return {
    feed,
    vouchSkill,
    unvouchSkill,
    listVouches,
    recordView,
    recordLinkClick,
    getWork,
    createWork,
    shareToCommunities,
    toggleSave,
    myAnalytics,
    vouchesReceived,
    getMe,
    userPosts,
    savedPosts,
    putSkills,
    putIntents,
    setIntentStatus,
    listShares,
    unshare,
    workAnalytics,
    updateWork,
    requestVerification,
    getVerification,
  };
}
