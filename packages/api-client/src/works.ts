/**
 * Work — the portfolio/work feed + its social layer (skill vouches, views).
 * Reconciled from apps/web/src/services/works.js and apps/mobile/src/services/works.ts
 * (backend: `services/api/src/modules/works` — `works.controller` — plus
 * `GET /portfolios/:id` from the content module for detail).
 *
 * A "work" is a post with `postType: 'work'`; cards surface **vouches**
 * (peer skill endorsements) and views rather than likes.
 *
 *   GET    /works/feed?scope=&sort=&cursor=   → { items, nextCursor, fallback?, isEmpty? }
 *   GET    /portfolios/:id                    → work detail
 *   GET    /works/:postId/vouches?skill=&cursor= → { items, nextCursor }
 *   POST   /works/:postId/vouches  { skill, note? }
 *   DELETE /works/:postId/vouches/:skill
 *   POST   /works/:postId/view    { source }
 *   POST   /posts/:postId/save               → { saved }   (save reuses the post endpoint)
 *   GET    /me/work-analytics                → aggregate creator analytics
 *   GET    /users/:userId/vouches-received   → micro-reference summary
 *
 * `client` is the object from `useApi()`. The mapped VM carries both a CSS
 * gradient string (`cover`, for the web client) and a flat hex color
 * (`coverColor`, for React Native, which can't render CSS gradients) —
 * pick whichever your renderer needs.
 */
import type { ApiClient } from "./client";

export const WORK_SCOPES = [
  { key: "discover", label: "Discover" },
  { key: "communities", label: "My Communities" },
];
export const WORK_SORTS = [
  { key: "recommended", label: "Recommended" },
  { key: "newest", label: "Newest" },
  { key: "most_vouched", label: "Most vouched" },
];

export const WORK_INTENT_LABELS: Record<string, string> = {
  showcasing: "Showcasing",
  collaborators: "Looking for collaborators",
  opportunities: "Open to opportunities",
  feedback: "Seeking feedback",
  beta_testers: "Want beta testers",
  investors: "Seeking investors",
  hiring: "Hiring",
};

export function titleCase(s: string) {
  return String(s || "")
    .replace(/_/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function monthYear(iso: string) {
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? ""
    : d.toLocaleDateString(undefined, { month: "short", year: "numeric" });
}

export function formatWorkCount(n: unknown) {
  const v = Number(n) || 0;
  if (v >= 1_000_000)
    return `${(v / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
  if (v >= 1_000) return `${(v / 1_000).toFixed(1).replace(/\.0$/, "")}K`;
  return String(v);
}

function authorName(a: any) {
  const full = [a?.firstName, a?.lastName].filter(Boolean).join(" ").trim();
  return full || a?.username || "Someone";
}

const GRADIENTS = [
  "linear-gradient(135deg,#6366F1,#8B5CF6)",
  "linear-gradient(135deg,#F43F5E,#F97316)",
  "linear-gradient(135deg,#0EA5E9,#22C55E)",
  "linear-gradient(135deg,#F59E0B,#EAB308)",
  "linear-gradient(135deg,#8B5CF6,#EC4899)",
  "linear-gradient(135deg,#14B8A6,#0EA5E9)",
];
const SOLID_COLORS = [
  "#6366F1",
  "#F43F5E",
  "#0EA5E9",
  "#F59E0B",
  "#8B5CF6",
  "#14B8A6",
];

function hashOf(id = "") {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return h;
}
/** CSS gradient string — web only (React Native can't render a `background` shorthand). */
export function coverFor(id = "") {
  return GRADIENTS[hashOf(id) % GRADIENTS.length];
}
/** Flat hex color at the same index as {@link coverFor} — for React Native. */
export function coverColorFor(id = "") {
  return SOLID_COLORS[hashOf(id) % SOLID_COLORS.length];
}

/** ApiWorkItem (feed) → a flat card VM. */
export function mapWorkCard(w: any) {
  const meta = w.workMeta ?? {};
  return {
    id: w.id,
    authorId: w.author?.id ?? null,
    authorUsername: w.author?.username ?? null,
    authorName: authorName(w.author),
    authorRole: w.author?.headline ?? "",
    authorAvatarUrl: w.author?.avatarUrl ?? null,
    verified: w.author?.isVerified ?? false,
    title: w.title,
    typeLabel: w.workType ? titleCase(w.workType) : "Project",
    dateLabel: monthYear(w.createdAt),
    summary: w.summary ?? "",
    cover: coverFor(w.id),
    coverColor: coverColorFor(w.id),
    coverUrl: w.coverUrl ?? w.coverMedia?.cdnUrl ?? null,
    coverMediaId: w.coverMediaId ?? null,
    isSaved: w.isSaved ?? false,
    skills: meta.skills ?? [],
    intents: (meta.intents ?? []).map((i: any) => ({
      label:
        i.detail?.trim() ||
        WORK_INTENT_LABELS[i.intentType] ||
        titleCase(i.intentType),
      active: i.status === "active" || i.status === "open",
    })),
    vouchCount: meta.vouchCount ?? 0,
    viewCount: meta.viewCount ?? 0,
    commentCount: w.counts?.comment ?? 0,
    myVouchedSkills: meta.myVouchedSkills ?? [],
    // The feed embeds a compact report only after verification clears its threshold.
    workVerified: !!meta.verification && meta.verification.verified !== false,
    workScore: meta.verification?.workScore ?? null,
    awaitingVerification: w.status === "pending_verification",
  };
}

/** GET /portfolios/:id → work detail VM. */
export function mapWorkDetail(w: any) {
  const links = [
    ["GitHub", w.githubUrl],
    ["Figma", w.figmaUrl],
    ["YouTube", w.youtubeUrl],
    ["Docs", w.docsUrl],
    ["Medium", w.mediumUrl],
    ["Dribbble", w.dribbbleUrl],
  ]
    .filter(([, url]) => !!url)
    .map(([label, url]) => ({ label, url }));

  // One-time GitHub submission: the repository and the commit locked at publish.
  const s = w.submission;
  const submission = s
    ? {
        repo: s.repoFullName as string,
        branch: s.branch as string,
        shortSha: String(s.commitSha).slice(0, 7),
        commitUrl: `${s.repoUrl}/tree/${s.commitSha}`,
        lockedAt: s.lockedAt as string,
      }
    : null;

  return {
    id: w.id,
    submission,
    authorId: w.author?.id ?? null,
    authorUsername: w.author?.username ?? null,
    authorName: authorName(w.author),
    authorRole: w.author?.headline ?? "",
    authorAvatarUrl: w.author?.avatarUrl ?? null,
    verified: w.author?.isVerified ?? false,
    title: w.title,
    typeLabel: w.workType ? titleCase(w.workType) : "Project",
    dateLabel: monthYear(w.createdAt),
    summary: w.shortDescription ?? "",
    cover: coverFor(w.id),
    coverColor: coverColorFor(w.id),
    coverUrl: w.coverUrl ?? w.coverMedia?.cdnUrl ?? null,
    coverMediaId: w.coverMediaId ?? null,
    raw: w,
    skills: w.skills ?? [],
    intents: (w.intents ?? []).map((i: any) => ({
      id: i.id,
      label:
        i.detail?.trim() ||
        WORK_INTENT_LABELS[i.intentType] ||
        titleCase(i.intentType),
      status: i.status,
    })),
    blocks: (w.blocks ?? []).map((b: any, i: number) => ({
      ...b,
      key: b.id ?? `b${i}`,
      kind: b.blockType,
      text: b.contentText ?? "",
      url: b.cdnUrl ?? b.media?.cdnUrl ?? b.meta?.url,
    })),
    links,
    vouchCount: w.vouchCount ?? 0,
    viewCount: w.viewCount ?? 0,
    commentCount: w.counts?.comment ?? 0,
    isSaved: w.isSaved ?? false,
    status: w.status ?? "published",
    awaitingVerification: w.status === "pending_verification",
    myVouchedSkills: w.myVouchedSkills ?? [],
    createdAt: w.createdAt,
  };
}

// ---- requests ----------------------------------------------------------

export function workFeed(
  client: ApiClient,
  {
    scope = "discover",
    sort = "recommended",
    cursor,
  }: { scope?: string; sort?: string; cursor?: string } = {},
) {
  const q = new URLSearchParams({ scope, sort });
  if (cursor) q.set("cursor", cursor);
  return client.get(`/works/feed?${q.toString()}`);
}

export const getWork = (client: ApiClient, id: string) =>
  client.get(`/portfolios/${id}`);
export const listWorkVouches = (
  client: ApiClient,
  id: string,
  { skill, cursor }: { skill?: string; cursor?: string } = {},
) => {
  const q = new URLSearchParams();
  if (skill) q.set("skill", skill);
  if (cursor) q.set("cursor", cursor);
  const qs = q.toString();
  return client.get(`/works/${id}/vouches${qs ? `?${qs}` : ""}`);
};
export const vouchWork = (
  client: ApiClient,
  id: string,
  skill: string,
  note?: string,
) => client.post(`/works/${id}/vouches`, note ? { skill, note } : { skill });
export const unvouchWork = (client: ApiClient, id: string, skill: string) =>
  client.del(`/works/${id}/vouches/${encodeURIComponent(skill)}`);
export const recordWorkView = (
  client: ApiClient,
  id: string,
  source = "feed",
) => client.post(`/works/${id}/view`, { source });
export const toggleSaveWork = (client: ApiClient, id: string) =>
  client.post(`/posts/${id}/save`, {});
export const myWorkAnalytics = (client: ApiClient) =>
  client.get("/me/work-analytics");
export const vouchesReceived = (client: ApiClient, userId: string) =>
  client.get(`/users/${userId}/vouches-received`);
