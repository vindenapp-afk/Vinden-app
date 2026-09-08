// Mock/static data for the Work section (portfolio / case-study feed with
// peer vouching). No network calls.

export const WORK_TABS = ['Discover', 'My Work', 'Saved']

export const WORK_FEED_FILTERS = ['All', 'Following', 'My Communities', 'Recommended']

export const WORK_POSTS = [
  {
    id: 'redesign-college',
    author: { name: 'Ananya Mehta', company: 'SwiftEats', avatarColor: '#D21673' },
    postedTime: '5h ago',
    viewsLabel: '640 views',
    title: 'Redesigning the College Website',
    verifiedScore: 87,
    category: 'UX Case Study',
    date: 'Jan 2024',
    description:
      "Led the redesign of my college's official website to improve navigation and mobile responsiveness. Conducted user interviews, created wireframes in Figma, and collaborated with a dev team for implementation.",
    link: 'figma.com/redesign-college',
    cover: 'linear-gradient(135deg,#F43F5E,#6366F1)',
    status: 'open',
    tags: ['UI/UX', 'Case Study', 'Web Design'],
    vouches: 12,
    comments: 9,
    views: '640',
    reposts: 140,
    communities: [
      { name: 'React India', color: 'blue' },
      { name: 'Backend Guild', color: 'green' },
    ],
    skillVouches: [
      { skill: 'UI/UX', vouchedBy: 12, note: '1 senior', progress: 0.75 },
      { skill: 'Web Design', vouchedBy: 7, progress: 0.5 },
    ],
    commentsList: [
      {
        id: 'c1',
        name: 'Marcus Oduya',
        time: '1d',
        text: 'The IA overhaul is clean — how did you validate the new nav labels?',
        likes: 12,
        replies: [
          {
            id: 'c1r1',
            name: 'Ananya Mehta',
            time: '1d',
            text: 'Card-sorting with 14 students, then tree tests before hi-fi. Writing it up soon!',
            likes: 8,
          },
        ],
      },
      { id: 'c2', name: 'Lena Koh', time: '6h', text: 'Vouched for UI/UX — solid, repeatable process.', likes: 5, replies: [] },
    ],
  },
  {
    id: 'startup-mvp',
    author: { name: 'Rajeev Kumar', company: 'Hevo', avatarColor: '#0A75A6' },
    postedTime: '1d ago',
    viewsLabel: '1.1K views',
    title: 'Startup Project (MVP): Booking Flow in 3 Weeks',
    verifiedScore: 92,
    category: 'Product Build',
    date: 'Feb 2024',
    description:
      'Shipped a lean MVP for a booking platform in three weeks — Next.js frontend, Stripe payments, and a Postgres backend. Focused on the smallest flow that proves the core value.',
    link: 'github.com/rajeev/booking-mvp',
    cover: 'linear-gradient(135deg,#0EA5E9,#22C55E)',
    status: 'match',
    tags: ['Product', 'Full-Stack', 'MVP'],
    vouches: 24,
    comments: 14,
    views: '1.1K',
    reposts: 60,
    communities: [
      { name: 'Founders Club', color: 'green' },
      { name: 'Tech Builders', color: 'teal' },
    ],
    skillVouches: [
      { skill: 'Full-Stack', vouchedBy: 24, note: '3 senior', progress: 0.9 },
      { skill: 'Product Thinking', vouchedBy: 10, progress: 0.6 },
    ],
    commentsList: [
      { id: 'c1', name: 'Priya Sharma', time: '20h', text: 'Three weeks end to end is impressive — what did you cut from scope?', likes: 6, replies: [] },
    ],
  },
  {
    id: 'marketing-campaign',
    author: { name: 'Priya Sharma', company: 'Rise Podcast', avatarColor: '#996206' },
    postedTime: '2d ago',
    viewsLabel: '2.3K views',
    title: 'Marketing Campaign: 0 to 50K Listeners',
    verifiedScore: 78,
    category: 'Growth Case Study',
    date: 'Dec 2023',
    description:
      'Ran the launch campaign for a podcast from zero to 50K monthly listeners in four months using a mix of short-form clips, creator partnerships, and a referral loop.',
    link: 'notion.so/priya/podcast-growth',
    cover: 'linear-gradient(135deg,#F59E0B,#EC4899)',
    status: 'collab',
    tags: ['Growth', 'Content', 'Marketing'],
    vouches: 18,
    comments: 11,
    views: '2.3K',
    reposts: 95,
    communities: [
      { name: 'Content Creators', color: 'purple' },
      { name: 'Career Launchpad', color: 'blue' },
    ],
    skillVouches: [
      { skill: 'Growth Marketing', vouchedBy: 18, note: '2 senior', progress: 0.7 },
      { skill: 'Content Strategy', vouchedBy: 9, progress: 0.55 },
    ],
    commentsList: [
      { id: 'c1', name: 'Aman Verma', time: '1d', text: 'The referral loop breakdown is gold — do you have a template?', likes: 9, replies: [] },
    ],
  },
  {
    id: 'code-project',
    author: { name: 'Aman Verma', company: 'BuildFast', avatarColor: '#7C3AED' },
    postedTime: '3d ago',
    viewsLabel: '980 views',
    title: 'Code Project: Realtime Collaboration Engine',
    verifiedScore: 95,
    category: 'Engineering',
    date: 'Nov 2023',
    description:
      'Built a CRDT-based realtime collaboration engine from scratch to understand conflict resolution at the protocol level, then open-sourced it.',
    link: 'github.com/amanv/crdt-engine',
    cover: 'linear-gradient(135deg,#312E81,#0EA5E9)',
    status: 'open',
    tags: ['Engineering', 'Open Source'],
    vouches: 31,
    comments: 22,
    views: '980',
    reposts: 120,
    communities: [{ name: 'Tech Builders', color: 'teal' }],
    skillVouches: [
      { skill: 'Systems Design', vouchedBy: 31, note: '5 senior', progress: 0.95 },
      { skill: 'TypeScript', vouchedBy: 20, progress: 0.8 },
    ],
    commentsList: [
      { id: 'c1', name: 'Lena Koh', time: '2d', text: 'How did you handle tombstone garbage collection?', likes: 7, replies: [] },
    ],
  },
  {
    id: 'design-creative',
    author: { name: 'Ananya Mehta', company: 'SwiftEats', avatarColor: '#D21673' },
    postedTime: '4d ago',
    viewsLabel: '1.4K views',
    title: 'Design & Creative: Brand Refresh for a Food Delivery App',
    verifiedScore: 84,
    category: 'Brand Design',
    date: 'Oct 2023',
    description:
      'A full brand refresh — new mark, color system, and packaging templates — designed to feel warmer and more local than the category default.',
    link: 'behance.net/ananya/swifteats-refresh',
    cover: 'linear-gradient(135deg,#DB2777,#F59E0B)',
    status: 'open',
    tags: ['Branding', 'Design System'],
    vouches: 16,
    comments: 8,
    views: '1.4K',
    reposts: 70,
    communities: [{ name: 'Design Circle', color: 'crimson' }],
    skillVouches: [{ skill: 'Brand Design', vouchedBy: 16, note: '2 senior', progress: 0.65 }],
    commentsList: [],
  },
  {
    id: 'jizan-food-discovery-checkout',
    author: { name: 'Jizan K', company: 'SwiftEats', avatarColor: '#996206' },
    postedTime: '1 week ago',
    viewsLabel: '1.2K views',
    title: 'UX Case Study: Improving Food Discovery & Checkout Flow',
    verifiedScore: 87,
    category: 'UX Case Study',
    date: 'Jan 2024',
    description:
      "As part of SwiftEats' 2025 redesign, I led the overhaul of the food discovery and checkout process. The goal was to reduce cart abandonment, improve restaurant discovery, and create a seamless ordering experience for users.",
    link: 'figma.com/swifteats-checkout',
    cover: 'linear-gradient(135deg,#F59E0B,#EF4444)',
    status: 'open',
    tags: ['UI/UX', 'Case Study'],
    vouches: 12,
    comments: 140,
    views: '1.2K',
    reposts: 140,
    communities: [{ name: 'Design Circle', color: 'crimson' }],
    skillVouches: [{ skill: 'UI/UX', vouchedBy: 12, note: '1 senior', progress: 0.75 }],
    commentsList: [],
  },
  {
    id: 'jizan-college-website-refresh',
    author: { name: 'Jizan K', company: 'IIT Mumbai', avatarColor: '#996206' },
    postedTime: '2 weeks ago',
    viewsLabel: '890 views',
    title: 'Redesigning the College Website',
    verifiedScore: 87,
    category: 'UX Case Study',
    date: 'Jan 2024',
    description:
      "Led the redesign of my college's official website to improve navigation and mobile responsiveness. Conducted user interviews, created wireframes in Figma, and collaborated with a dev team for implementation.",
    link: 'figma.com/redesign-iitb',
    cover: 'linear-gradient(135deg,#312E81,#0EA5E9)',
    status: 'open',
    tags: ['UI/UX', 'Web Design'],
    vouches: 12,
    comments: 140,
    views: '890',
    reposts: 140,
    communities: [{ name: 'Design Circle', color: 'crimson' }],
    skillVouches: [{ skill: 'Web Design', vouchedBy: 8, progress: 0.55 }],
    commentsList: [],
  },
]

export function getWorkPostById(id) {
  return WORK_POSTS.find((p) => p.id === id)
}

// ---------------------------------------------------------------------------
// Upload Flow (AI Layer) — the 5-step "Add Work" wizard from Figma.
// ---------------------------------------------------------------------------

export const UPLOAD_SOURCE_OPTIONS = [
  { id: 'github', label: 'GitHub', description: 'Repo, commits & languages get verified', categoryLabel: 'Code Project' },
  { id: 'figma', label: 'Figma', description: 'File preview + contribution check', categoryLabel: 'Design File' },
  { id: 'pdf', label: 'PDF / File', description: 'Case studies, papers, decks', categoryLabel: 'Case Study' },
  { id: 'url', label: 'URL', description: 'Live site or published work', categoryLabel: 'Published Work' },
  { id: 'loom', label: 'Loom / Video', description: 'Walkthroughs and demos', categoryLabel: 'Video Demo' },
]

// Cover gradients handed to a freshly-published work post, cycling by source.
export const UPLOAD_SOURCE_COVERS = {
  github: 'linear-gradient(135deg,#1E3A8A,#0EA5E9)',
  figma: 'linear-gradient(135deg,#F43F5E,#8B5CF6)',
  pdf: 'linear-gradient(135deg,#7C3AED,#DB2777)',
  url: 'linear-gradient(135deg,#0EA5E9,#22C55E)',
  loom: 'linear-gradient(135deg,#312E81,#0EA5E9)',
}

export const UPLOAD_INTENT_OPTIONS = [
  { id: 'showcasing', emoji: '✅', label: 'Just showcasing', description: 'Adding to my portfolio' },
  {
    id: 'collaborators',
    emoji: '🤝',
    label: 'Need collaborators',
    description: 'Find people to build with',
    detailPrompt: 'Who are you looking for?',
    detailPlaceholder: 'e.g. Backend Developer with FastAPI experience',
  },
  { id: 'opportunities', emoji: '💼', label: 'Open to opportunities', description: 'Signal recruiters discreetly' },
  { id: 'feedback', emoji: '🧑‍🎨', label: 'Looking for feedback', description: 'Get critique from the community' },
  { id: 'beta', emoji: '🚀', label: 'Looking for beta testers', description: 'Get early users' },
  { id: 'investors', emoji: '💰', label: 'Looking for investors', description: 'Raise for this project' },
  { id: 'hire', emoji: '🎯', label: 'Looking to hire', description: 'Recruit for your team' },
]

// Maps a set of chosen intents down to the single status badge WorkPostCard /
// WorkDetailScreen know how to render (priority order below), plus an
// optional free-text detail (e.g. "Need collaborators: Backend Dev").
export function deriveStatusFromIntents(intentIds, intentDetail) {
  if (intentIds.includes('collaborators')) return { status: 'collab', statusDetail: intentDetail || undefined }
  if (intentIds.includes('hire')) return { status: 'hire' }
  if (intentIds.includes('opportunities')) return { status: 'open' }
  return { status: null }
}

function slugify(str) {
  return str
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '')
}

function formatMonthYear(date = new Date()) {
  return date.toLocaleDateString('en-US', { month: 'short', year: 'numeric' })
}

// Builds a fresh WORK_POSTS-shaped object from the Upload Flow's collected
// answers. Verification is simulated: the post publishes immediately with
// `pendingVerification: true` and a score already assigned behind the scenes,
// then WorkDetailScreen flips the badge to "Verified" a couple seconds later.
export function createWorkPost({ author, source, title, description, skills, date, intentIds, intentDetail, communities }) {
  const id = `${slugify(title || 'work')}-${Date.now().toString(36)}`
  const sourceMeta = UPLOAD_SOURCE_OPTIONS.find((s) => s.id === source)
  const { status, statusDetail } = deriveStatusFromIntents(intentIds || [], intentDetail)
  return {
    id,
    author,
    authorId: 'me',
    postedTime: 'now',
    viewsLabel: '0 views',
    title: title || 'Untitled work',
    verifiedScore: Math.min(98, 70 + (skills?.length || 0) * 4),
    pendingVerification: true,
    category: sourceMeta?.categoryLabel || 'Case Project',
    date: date || formatMonthYear(),
    description: description || '',
    link: '',
    cover: UPLOAD_SOURCE_COVERS[source] || UPLOAD_SOURCE_COVERS.pdf,
    status,
    statusDetail,
    intentIds: intentIds || [],
    tags: skills || [],
    vouches: 0,
    comments: 0,
    views: '0',
    reposts: 0,
    communities: communities || [],
    skillVouches: [],
    commentsList: [],
  }
}

// ---------------------------------------------------------------------------
// Vouch Flow (AI Layer)
// ---------------------------------------------------------------------------

// How many vouches to allow in a session before nudging with the
// "vouches from you carry more weight when they're intentional" soft warning.
export const VOUCH_RATE_LIMIT_THRESHOLD = 3

// ---------------------------------------------------------------------------
// Analytics & Profile (AI Layer)
// ---------------------------------------------------------------------------

function parseCount(value) {
  if (typeof value === 'number') return value
  const str = String(value || '0').trim().toUpperCase()
  const match = /^([\d.]+)\s*(K|M)?$/.exec(str)
  if (!match) return parseInt(str, 10) || 0
  const num = parseFloat(match[1])
  if (match[2] === 'K') return Math.round(num * 1000)
  if (match[2] === 'M') return Math.round(num * 1000000)
  return Math.round(num)
}

export function formatCount(n) {
  if (n >= 1000000) return `${(n / 1000000).toFixed(n % 1000000 === 0 ? 0 : 1)}M`
  if (n >= 1000) return `${(n / 1000).toFixed(n % 1000 === 0 ? 0 : 1)}K`
  return String(n)
}

// Aggregates the `skillVouches` on a set of work posts into one row per
// skill (used for the own-profile "Skills — peer verified" list).
export function aggregateSkillVouches(posts) {
  const map = new Map()
  ;(posts || []).forEach((post) => {
    ;(post.skillVouches || []).forEach((v) => {
      const existing = map.get(v.skill) || { skill: v.skill, vouchedBy: 0, seniorCount: 0, progress: 0 }
      existing.vouchedBy += v.vouchedBy || 0
      const seniorMatch = /(\d+)\s*senior/i.exec(v.note || '')
      if (seniorMatch) existing.seniorCount += parseInt(seniorMatch[1], 10)
      existing.progress = Math.max(existing.progress, v.progress || 0)
      map.set(v.skill, existing)
    })
  })
  return [...map.values()].sort((a, b) => b.vouchedBy - a.vouchedBy)
}

// Skills that show up as tags on the person's own work but haven't collected
// a peer vouch yet — Figma's "Demonstrated skills · verified work, no
// vouches yet" section.
export function getDemonstratedSkills(posts, peerVerified) {
  const verifiedNames = new Set((peerVerified || []).map((v) => v.skill))
  const seen = new Set()
  const out = []
  ;(posts || []).forEach((post) => {
    ;(post.tags || []).forEach((t) => {
      if (!verifiedNames.has(t) && !seen.has(t)) {
        seen.add(t)
        out.push(t)
      }
    })
  })
  return out
}

const VOUCHER_NAME_POOL = [
  { name: 'Lena Koh', avatarColor: '#167F3D' },
  { name: 'Marcus Oduya', avatarColor: '#0A75A6' },
  { name: 'Jia Tan', avatarColor: '#B94E05' },
  { name: 'Priya Sharma', avatarColor: '#996206' },
  { name: 'Aman Verma', avatarColor: '#7C3AED' },
  { name: 'Rosa Delgado', avatarColor: '#DA0C30' },
  { name: 'Kenji Ito', avatarColor: '#5558F0' },
  { name: 'Devon Price', avatarColor: '#876805' },
  { name: 'Ines Duarte', avatarColor: '#7D49F5' },
  { name: 'Sana Iqbal', avatarColor: '#0E7C70' },
]

const VOUCHER_NOTE_POOL = [
  'Solid, repeatable process.',
  'Went in thinking it would be basic — it wasn’t.',
  'Clean execution, would work with them again.',
  'Vouched via the source repo’s README.',
  '',
]

function hashString(str) {
  let h = 0
  for (let i = 0; i < str.length; i += 1) h = (h * 31 + str.charCodeAt(i)) >>> 0
  return h
}

// Deterministically generates a display list of "who vouched for this
// skill" rows for the Vouchers modal. The app doesn't model per-voucher
// identity on every seeded post, so this fills the count Hatch already
// reports (`vouchedBy`) with a stable, illustrative set of peers.
export function getVouchersForSkill(skill, vouchedBy, seniorCount) {
  const seed = hashString(skill)
  const count = Math.min(vouchedBy || 0, VOUCHER_NAME_POOL.length)
  const out = []
  for (let i = 0; i < count; i += 1) {
    const person = VOUCHER_NAME_POOL[(seed + i) % VOUCHER_NAME_POOL.length]
    out.push({
      id: `${skill}-${i}`,
      name: person.name,
      avatarColor: person.avatarColor,
      senior: i < (seniorCount || 0),
      note: VOUCHER_NOTE_POOL[(seed + i) % VOUCHER_NOTE_POOL.length],
    })
  }
  return out
}

function formatWeekRange() {
  const end = new Date()
  const start = new Date(end)
  start.setDate(end.getDate() - 6)
  const fmt = (d) => d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
  return `${fmt(start)} – ${fmt(end)}`
}

// Builds the "Creator Analytics" dashboard payload for the free tier, mixing
// real numbers rolled up from the person's own posts with a small amount of
// illustrative recruiter-side activity (data the app has no other source
// for, since no other simulated user is "browsing" in this build).
export function getWorkAnalytics(posts) {
  const list = posts || []
  const totalViews = list.reduce((sum, p) => sum + parseCount(p.views), 0)
  const totalVouches = list.reduce((sum, p) => sum + (p.vouches || 0), 0)
  const peerVerified = aggregateSkillVouches(list)
  const trendingSkill = peerVerified[0]?.skill || list[0]?.tags?.[0] || null

  return {
    weekRange: formatWeekRange(),
    portfolioViews: totalViews,
    portfolioViewsChangePct: 18,
    vouchesGained: totalVouches,
    vouchesGainedChangePct: 9,
    recruiterInterestCount: 3,
    trendingSkill: trendingSkill
      ? {
          skill: trendingSkill,
          note: `1 came from a senior ${trendingSkill.split(' ')[0]} designer. Works tagged ${trendingSkill} are getting 2.3× more views.`,
        }
      : null,
    recruiterActivity: [
      { id: 'r1', initials: 'S', avatarColor: '#D21673', text: '3 recruiters viewed your case study this week' },
      { id: 'r2', initials: 'J', avatarColor: '#0A75A6', text: 'You get a ping whenever a recruiter opens your work.' },
    ],
    perWorkPerformance: list.map((p) => ({
      id: p.id,
      title: p.title,
      cover: p.cover,
      views: parseCount(p.views),
      comments: p.comments || 0,
      vouches: p.vouches || 0,
    })),
    peerBenchmark: {
      you: Math.min(1, 0.4 + totalVouches / 60),
      peers: 0.74,
      caption: 'Designers with similar skills to yours also list Figma and Design Systems.',
    },
    recentActivity: [
      list[0] ? { id: 'a1', text: `Someone vouched for ${peerVerified[0]?.skill || 'a skill'} on "${list[0].title}"`, time: '2h ago' } : null,
      list[0] ? { id: 'a2', text: `A recruiter viewed "${list[0].title}"`, time: 'Yesterday' } : null,
      list[1] ? { id: 'a3', text: `A recruiter viewed "${list[1].title}"`, time: 'Yesterday' } : null,
    ].filter(Boolean),
  }
}
