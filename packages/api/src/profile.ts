/**
 * Profile — ported from frontend/src/services/profile.js. See backend
 * src/modules/profile. `client` is the object from `useApi()`.
 */
import type { ApiClient } from "./client";

export const EMPLOYMENT_LABELS: Record<string, string> = {
  full_time: "Full-time",
  part_time: "Part-time",
  contract: "Contract",
  internship: "Internship",
  freelance: "Freelance",
  co_founder: "Co-founder",
};

export function fullName(u: any) {
  if (!u) return "Someone";
  const full = [u.firstName, u.lastName].filter(Boolean).join(" ").trim();
  return full || u.username || "Someone";
}

export function compactCount(n: unknown) {
  const v = Number(n) || 0;
  if (v >= 1_000_000)
    return `${(v / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
  if (v >= 1_000) return `${(v / 1_000).toFixed(1).replace(/\.0$/, "")}K`;
  return String(v);
}

function year(iso?: string) {
  if (!iso) return "";
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? ""
    : d.toLocaleDateString(undefined, { month: "short", year: "numeric" });
}

export function dateRange(
  startDate?: string,
  endDate?: string,
  isCurrent?: boolean,
) {
  const s = year(startDate);
  const e = isCurrent ? "Present" : year(endDate);
  if (!s && !e) return "";
  return [s, e].filter(Boolean).join(" – ");
}

export function activitySentence(a: any, who = "They") {
  const t = String(a.activityType || "").toLowerCase();
  const map: [RegExp, string][] = [
    [/post\.(created|published)/, `${who} shared a post`],
    [/post\.reacted|reaction/, `${who} reacted to a post`],
    [/comment/, `${who} commented on a post`],
    [
      /connection\.(accepted|created|requested)/,
      `${who} made a new connection`,
    ],
    [/work|portfolio|vouch/, `${who} updated their work`],
    [/event\.(rsvp|created|published)/, `${who} is going to an event`],
    [/community\.(joined|created)/, `${who} joined a community`],
  ];
  return map.find(([re]) => re.test(t))?.[1] ?? `${who} had activity`;
}

export function entityRoute(entityType: string, entityId: string) {
  switch (String(entityType || "").toLowerCase()) {
    case "post":
    case "comment":
      return `/posts/${entityId}`;
    case "event":
      return `/events/${entityId}`;
    case "community":
      return `/community/${entityId}`;
    case "portfolio":
    case "work":
      return `/work/${entityId}`;
    default:
      return null;
  }
}

export const getMe = (client: ApiClient) => client.get("/auth/me");
export const getProfile = (client: ApiClient, username: string) =>
  client.get(`/profiles/${username}`);
export const getTimeline = (
  client: ApiClient,
  username: string,
  cursor?: string,
) =>
  client.get(
    `/profiles/${username}/timeline-activities${cursor ? `?cursor=${cursor}` : ""}`,
  );
export const getProfilePosts = (
  client: ApiClient,
  username: string,
  cursor?: string,
) =>
  client.get(`/profiles/${username}/posts${cursor ? `?cursor=${cursor}` : ""}`);

export const updateProfile = (
  client: ApiClient,
  body: Record<string, unknown>,
) => client.patch("/profiles/me", body);
export const addExperience = (
  client: ApiClient,
  body: Record<string, unknown>,
) => client.post("/profiles/me/experiences", body);
export const deleteExperience = (client: ApiClient, id: string) =>
  client.del(`/profiles/me/experiences/${id}`);
export const addEducation = (
  client: ApiClient,
  body: Record<string, unknown>,
) => client.post("/profiles/me/educations", body);
export const deleteEducation = (client: ApiClient, id: string) =>
  client.del(`/profiles/me/educations/${id}`);
export const addSkill = (client: ApiClient, skill: string) =>
  client.post("/profiles/me/skills", { skill });
export const deleteSkill = (client: ApiClient, skill: string) =>
  client.del(`/profiles/me/skills/${encodeURIComponent(skill)}`);
export const addSocialLink = (
  client: ApiClient,
  platform: string,
  url: string,
) => client.post("/profiles/me/social-links", { platform, url });
export const deleteSocialLink = (client: ApiClient, platform: string) =>
  client.del(`/profiles/me/social-links/${encodeURIComponent(platform)}`);

/** Validate calendar dates before building an experience/education request. */
export function profileDates(start: string, end: string, current: boolean) {
  const parse = (value: string) => {
    const trimmed = value.trim();
    if (!trimmed) return undefined;
    if (!/^\d{4}-\d{2}(-\d{2})?$/.test(trimmed))
      throw new Error("Use YYYY-MM or YYYY-MM-DD for dates.");
    const full = trimmed.length === 7 ? trimmed + "-01" : trimmed;
    const date = new Date(full + "T00:00:00.000Z");
    if (
      !Number.isFinite(date.getTime()) ||
      date.toISOString().slice(0, 10) !== full
    )
      throw new Error("Enter a valid calendar date.");
    return date.toISOString();
  };
  const startDate = parse(start),
    endDate = current ? undefined : parse(end);
  if (startDate && endDate && startDate > endDate)
    throw new Error("End date must be on or after the start date.");
  return { startDate, endDate, isCurrent: current };
}
