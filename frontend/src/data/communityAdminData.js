// Mock/static data for a community's admin layer — the "Communities · AI
// Layer additions" frames from Figma: the Moderator Panel (Moderator +
// Analyst tabs), role management, and per-member reputation. No network
// calls; everything here is derived from the community/posts/work-post mock
// data that already exists, plus a small amount of illustrative filler for
// numbers (churn rate, avg attendance) the app has no other source for.

import { WORK_POSTS, aggregateSkillVouches } from './workData.js'

export const COMMUNITY_ROLE_OPTIONS = ['Admin', 'Moderator', 'Analyst', 'Member']

function parseCount(value) {
  const str = String(value || '0').trim().toUpperCase()
  const match = /^([\d.]+)\s*(K|M)?/.exec(str)
  if (!match) return parseInt(str, 10) || 0
  const num = parseFloat(match[1])
  if (match[2] === 'K') return Math.round(num * 1000)
  if (match[2] === 'M') return Math.round(num * 1000000)
  return Math.round(num)
}

// A member counts as "Senior" (the badge Figma shows next to some names)
// when they hold a leadership role in the community — a simple proxy since
// the app doesn't model professional seniority separately.
export function isSeniorMember(member) {
  return member.role === 'Admin' || member.role === 'Moderator'
}

// Cross-references a member's name against the Work section's seeded posts
// to surface a top peer-verified skill + vouch count on the Members ·
// Reputation list — the same aggregation used for the Work profile tab.
export function getMemberReputation(member) {
  const ownPosts = WORK_POSTS.filter((p) => p.author?.name === member.name)
  const skills = aggregateSkillVouches(ownPosts)
  return skills[0] || null
}

// Builds the Moderator tab's Reported Posts / Reported Comments / Flagged
// Users queues for a community. `posts` is the app's live (lifted) feed
// posts array, so "Remove Post" reflects real content.
export function getReportedContent(community, posts) {
  const communityPosts = (community.postIds || []).map((id) => (posts || []).find((p) => p.id === id)).filter(Boolean)
  const reportedPosts = communityPosts.slice(0, 1).map((p) => ({ id: p.id, post: p, reportCount: 4 }))

  const members = community.membersList || []
  const commenters = members.filter((m) => m.id !== 'me').slice(0, 2)
  const reportedComments = commenters.map((m, i) => ({
    id: `${community.id}-reported-comment-${i}`,
    name: m.name,
    avatarColor: m.avatarColor,
    text: i === 0 ? 'Amazing announcement! I’m really looking forward to seeing this...' : 'This feels off-topic for this community.',
    time: '1h ago',
    reportCount: 4,
  }))

  const flaggedUsers = members
    .filter((m) => m.role === 'Member' || !m.role)
    .slice(0, 1)
    .map((m) => ({ ...m, reportCount: 4 }))

  return { reportedPosts, reportedComments, flaggedUsers }
}

// Builds the Analyst tab's dashboard: real counts where the app already
// tracks them (members, posts, events), blended with a small amount of
// illustrative engagement/attendance detail Figma shows but this app has no
// other source for.
export function getCommunityAnalytics(community, posts) {
  const totalMembers = parseCount(community.memberCountLabel)
  const totalPosts = parseCount(community.postsCountLabel)
  const newMembers = Math.max(3, Math.round(totalMembers * 0.03))
  const activeMembers = Math.round(totalMembers * 0.68)

  const communityPosts = (community.postIds || []).map((id) => (posts || []).find((p) => p.id === id)).filter(Boolean)
  const avgLikes = communityPosts.length > 0 ? Math.round(communityPosts.reduce((s, p) => s + (p.likes || 0), 0) / communityPosts.length) : 23
  const totalComments = communityPosts.reduce((s, p) => s + (p.comments || 0), 0) || 8

  const growthSeries = [0.55, 0.62, 0.68, 0.7, 0.78, 0.82, 1].map((f) => Math.round((totalMembers * f) / 1.3))
  const weeklyEngagement = [0.5, 0.7, 0.9, 0.6, 1, 0.75, 0.4].map((f) => Math.round(40 * f))

  const topPosts = [...communityPosts].sort((a, b) => (b.likes || 0) - (a.likes || 0)).slice(0, 2)
  const topContributors = (community.membersList || []).slice(0, 3)

  return {
    memberAnalytics: { totalMembers, newMembers, activeMembers, churnRate: 2.1 },
    growthSeries,
    engagementAnalytics: { posts: totalPosts || communityPosts.length, avgLikes, comments: totalComments, replies: Math.round(totalComments * 0.6) },
    mostActiveDay: 'Wednesday',
    weeklyEngagement,
    eventAnalytics: { eventsThisMonth: (community.eventIds || []).length, avgAttendance: 42, attendanceRate: 78 },
    topPosts,
    topContributors,
  }
}
