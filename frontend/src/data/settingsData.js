// Mock/static option lists for the Settings and Edit Profile forms. No
// network calls — everything here is local session state.

export const SKILL_OPTIONS = [
  'Creative Visionary', 'Innovative Creator', 'Design Strategist', 'Design Student',
  'Design Investor', 'Tech Enthusiast', 'Product Strategy', 'UX Research', 'Fintech',
  'Frontend Development', 'Backend Development', 'Data Analysis', 'Public Speaking',
  'Leadership', 'Copywriting', 'Growth Marketing', 'No-code Tools', 'Brand Design',
  'Motion Design', 'Community Building',
]

export const JOURNEY_POINT_OPTIONS = ['Founder', 'Aspiring Founder', 'Operator', 'Student', 'Investor', 'Other']

export const INTEREST_OPTIONS = [
  'Startups', 'Product Design', 'Web Development', 'Freelancing', 'Content Creation', 'AI/ML',
  'UI/UX', 'Marketing', 'Career Growth', 'Networking', 'Community Building', 'Storytelling',
  'Personal Branding', 'Investing', 'No-code Tools', 'Pitching & Funding',
]

// The "Feed algorithm" block on Communities & Feed reuses the same shape as
// a Notifications section (a master toggle + individually toggleable
// items) — Figma shows it with these same four items.
export const FEED_ALGORITHM_ITEMS = [
  { key: 'new-followers', label: 'New followers' },
  { key: 'new-connections', label: 'New connections' },
  { key: 'mentions', label: 'Mentions' },
  { key: 'messages', label: 'Messages' },
]

export const LINKED_ACCOUNTS = [
  { key: 'linkedin', label: 'LinkedIn' },
  { key: 'github', label: 'GitHub' },
  { key: 'figma', label: 'Figma' },
]

export const INVOICES = [{ id: 'inv1', date: '14 October 2025' }]
