// Mock/static config for the Settings sub-pages (Account, Privacy &
// Visibility, Notifications, Integrations, Communities & Feed, Security &
// Access, Campus Representative, Data & Legal, Billing & Payments) and for
// the Edit Experience / Edit Education / Edit Skills forms reached from
// Edit Profile. No network calls — everything here is local session state.

export const EMPLOYMENT_TYPE_OPTIONS = ['Full-time', 'Part-time', 'Contract', 'Internship', 'Freelance']
export const WORK_MODE_OPTIONS = ['On-site', 'Hybrid', 'Remote']
export const PROGRAM_TYPE_OPTIONS = ['Full-time', 'Part-time', 'Online']

export const SKILL_OPTIONS = [
  'Creative Visionary', 'Innovative Creator', 'Design Strategist', 'Design Student',
  'Design Investor', 'Tech Enthusiast', 'Product Strategy', 'UX Research', 'Fintech',
  'Frontend Development', 'Backend Development', 'Data Analysis', 'Public Speaking',
  'Leadership', 'Copywriting', 'Growth Marketing', 'No-code Tools', 'Brand Design',
  'Motion Design', 'Community Building',
]

export const VISIBILITY_OPTIONS = ['Everyone', 'Community members', 'Connections only']
export const CONTACT_VISIBILITY_OPTIONS = ['Public', 'Connections only']

export const BLOCKED_ACCOUNTS = [
  { id: 'b1', name: 'Arjun Verma', role: 'Founder at Terra Solutions', avatarColor: '#0A75A6' },
  { id: 'b2', name: 'Priya Sharma', role: 'Freelance Web Developer', avatarColor: '#D21673' },
  { id: 'b3', name: 'Kiran Kumar', role: 'Student at Crestwood High', avatarColor: '#996206' },
  { id: 'b4', name: 'Rohan Singh', role: 'Student at NYU', avatarColor: '#167F3D' },
  { id: 'b5', name: 'Diya Patel', role: 'Content Creator', avatarColor: '#7D49F5' },
]

export const ACTIVE_SESSIONS = [
  { id: 's1', device: 'iPhone 14 Pro', location: 'Bengaluru' },
  { id: 's2', device: 'Nothing CMF 1', location: 'Kochi' },
]

// The "Notifications" screen: seven sections, each with its own master
// toggle plus individually-toggleable items — matches Figma's General /
// Social / Community / Events / Products & Launches / Jobs & Applications /
// Security groupings exactly.
export const NOTIFICATION_SECTIONS = [
  {
    key: 'general', label: 'General', items: [
      { key: 'new-followers', label: 'New followers' },
      { key: 'new-connections', label: 'New connections' },
      { key: 'mentions', label: 'Mentions' },
      { key: 'messages', label: 'Messages' },
    ],
  },
  {
    key: 'social', label: 'Social', items: [
      { key: 'comments', label: 'Someone comments on your post.' },
      { key: 'likes', label: 'Someone likes/reacts.' },
      { key: 'shares', label: 'Someone shares your post.' },
    ],
  },
  {
    key: 'community', label: 'Community', items: [
      { key: 'community-posts', label: 'New community posts (for communities you follow).' },
      { key: 'moderator-announcements', label: 'Moderator announcements.' },
      { key: 'community-invites', label: 'Community invites.' },
    ],
  },
  {
    key: 'events', label: 'Events', items: [
      { key: 'event-reminders', label: 'Upcoming event reminders' },
      { key: 'event-registration', label: 'Event registration confirmation.' },
      { key: 'event-suggestions', label: 'Event suggestions' },
    ],
  },
  {
    key: 'products-launches', label: 'Products & Launches', items: [
      { key: 'launch-upvotes', label: 'New launch upvotes' },
      { key: 'product-comments', label: 'Comments on product.' },
    ],
  },
  {
    key: 'jobs-applications', label: 'Jobs & Applications', items: [
      { key: 'job-alerts', label: 'New job alerts' },
      { key: 'application-updates', label: 'Application status updates.' },
    ],
  },
  {
    key: 'security', label: 'Security', items: [
      { key: 'device-login', label: 'New device login alert.' },
    ],
  },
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
