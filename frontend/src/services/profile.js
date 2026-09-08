/**
 * Profile — ported from the Expo app's `lib/profile.ts`. See backend
 * src/modules/profile.
 *   GET   /profiles/:username                      → { user, connectionState, vouchedSkills }
 *   GET   /profiles/:username/timeline-activities  → { activities_log, nextCursor }
 *   GET   /profiles/:username/posts                → feed-shaped { items, nextCursor, isEmpty }
 *   PATCH /profiles/me                             → update headline/about/location/…
 *   POST/DELETE /profiles/me/{experiences|educations|skills|social-links}
 *
 * `client` is the object from `useApi()`.
 */

export const EMPLOYMENT_LABELS = {
  full_time: 'Full-time',
  part_time: 'Part-time',
  contract: 'Contract',
  internship: 'Internship',
  freelance: 'Freelance',
  co_founder: 'Co-founder',
}

export function fullName(u) {
  if (!u) return 'Someone'
  const full = [u.firstName, u.lastName].filter(Boolean).join(' ').trim()
  return full || u.username || 'Someone'
}

/** Compact number: 1200 → "1.2K". */
export function compactCount(n) {
  const v = Number(n) || 0
  if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`
  if (v >= 1_000) return `${(v / 1_000).toFixed(1).replace(/\.0$/, '')}K`
  return String(v)
}

function year(iso) {
  if (!iso) return ''
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString(undefined, { month: 'short', year: 'numeric' })
}

/** "Jan 2022 – Present" / "2019 – 2023". */
export function dateRange(startDate, endDate, isCurrent) {
  const s = year(startDate)
  const e = isCurrent ? 'Present' : year(endDate)
  if (!s && !e) return ''
  return [s, e].filter(Boolean).join(' – ')
}

/** A friendly one-liner for a timeline activity row. */
export function activitySentence(a, who = 'They') {
  const t = String(a.activityType || '').toLowerCase()
  const map = [
    [/post\.(created|published)/, `${who} shared a post`],
    [/post\.reacted|reaction/, `${who} reacted to a post`],
    [/comment/, `${who} commented on a post`],
    [/connection\.(accepted|created|requested)/, `${who} made a new connection`],
    [/work|portfolio|vouch/, `${who} updated their work`],
    [/event\.(rsvp|created|published)/, `${who} is going to an event`],
    [/community\.(joined|created)/, `${who} joined a community`],
  ]
  return map.find(([re]) => re.test(t))?.[1] ?? `${who} had activity`
}

/** react-router path for an activity/entity, or null. */
export function entityRoute(entityType, entityId) {
  switch (String(entityType || '').toLowerCase()) {
    case 'post':
    case 'comment':
      return `/posts/${entityId}`
    case 'event':
      return `/events/${entityId}`
    case 'community':
      return `/community/${entityId}`
    case 'portfolio':
    case 'work':
      return `/work/${entityId}`
    default:
      return null
  }
}

// ---- requests ----
export const getMe = (client) => client.get('/auth/me')
export const getProfile = (client, username) => client.get(`/profiles/${username}`)
export const getTimeline = (client, username, cursor) =>
  client.get(`/profiles/${username}/timeline-activities${cursor ? `?cursor=${cursor}` : ''}`)
export const getProfilePosts = (client, username, cursor) =>
  client.get(`/profiles/${username}/posts${cursor ? `?cursor=${cursor}` : ''}`)

export const updateProfile = (client, body) => client.patch('/profiles/me', body)
export const addExperience = (client, body) => client.post('/profiles/me/experiences', body)
export const deleteExperience = (client, id) => client.del(`/profiles/me/experiences/${id}`)
export const addEducation = (client, body) => client.post('/profiles/me/educations', body)
export const deleteEducation = (client, id) => client.del(`/profiles/me/educations/${id}`)
export const addSkill = (client, skill) => client.post('/profiles/me/skills', { skill })
export const deleteSkill = (client, skill) => client.del(`/profiles/me/skills/${encodeURIComponent(skill)}`)
export const addSocialLink = (client, platform, url) => client.post('/profiles/me/social-links', { platform, url })
export const deleteSocialLink = (client, platform) =>
  client.del(`/profiles/me/social-links/${encodeURIComponent(platform)}`)
