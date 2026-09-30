// Ported from frontend/src/data/mockData.js (the subset onboarding needs).

// 6×4 sprite of illustrated avatars (assets/onboarding/avatars.png, 726×500,
// cut from the Figma avatar picker). col/row address a cell; color is the
// avatar's background colour.
export const AVATAR_GRID = { cols: 6, rows: 4, cellW: 121, cellH: 125, sheetW: 726, sheetH: 500 } as const
export const PRESET_AVATARS = [
  '#6366F1', '#8B5CF6', '#3B82F6', '#22C55E', '#F97316', '#EC4899',
  '#F43F5E', '#EAB308', '#F59E0B', '#0EA5E9', '#16A34A', '#14B8A6',
  '#DB2777', '#DC2626', '#D97706', '#B91C1C', '#7C3AED', '#DC2626',
  '#F59E0B', '#0891B2', '#059669', '#BE123C', '#7C3AED', '#2563EB',
].map((color, i) => ({ id: `avatar-${i}`, color, col: i % 6, row: Math.floor(i / 6) }))

export type RoleId = 'student' | 'founder' | 'professional' | 'freelancer'

// `icon` indexes into the 2x2 sprite at assets/onboarding/role-icons.png (0
// top-left .. 3 bottom-right) — see src/components/RoleIcon.tsx for the crop
// math. List order matches Figma's "Tell us about yourself" frame; icon
// indices are tied to the sprite's actual quadrant per role, not list order.
export const ROLE_OPTIONS: { id: RoleId; label: string; icon: 0 | 1 | 2 | 3 }[] = [
  { id: 'student', label: 'Student', icon: 0 },
  { id: 'founder', label: 'Founder', icon: 1 },
  { id: 'professional', label: 'Working Professional', icon: 3 },
  { id: 'freelancer', label: 'Freelancer', icon: 2 },
]

export const INTERESTS = [
  'JavaScript', 'AI Tech', 'New Tech', 'Video Editing', 'Hobbies', 'Python',
  'Data Science', 'Machine Learning', 'Cloud Computing', 'Cybersecurity',
  'Web Development', 'Mobile Development', 'Game Development', 'UI/UX Design',
  'Databases', 'Sci-Fi', 'Fantasy', 'Comics', 'Board Games', 'Card Games',
  'Cosplay', 'Roleplaying', 'Puzzles', 'Stargazing', 'Astronomy', 'Birdwatching',
  'Hiking', 'Camping', 'Fishing', 'Gardening', 'Woodworking', 'Pottery', 'Knitting',
]

export const CAREER_GOALS = [
  'Learning new skills', 'Looking for opportunities', 'Open to freelance',
  'Networking only', 'Exploring new industries',
]

export const PROJECT_PREFERENCES = ['Short-term', 'Long-term', 'Retainer basis']

// Onboarding's "Join communities" step uses the same mock catalog the web app
// does — these ids are NOT real backend UUIDs, so AuthProvider.finishOnboarding
// filters them out before POSTing (see its UUID_RE check). Cosmetic today on
// both clients; wiring it to GET /communities/recommended is M3 scope.
export type OnboardingCommunity = {
  id: string
  name: string
  icon: string
  description: string
  members: string
  live: string
  tags: string[]
  socialProof: string
  /** Colour of the "Join Community" button and the card's tinted outline. */
  color: string
  photo: number
}

export const ONBOARDING_COMMUNITIES: OnboardingCommunity[] = [
  {
    id: 'founders-club', name: 'Founders Club', icon: '🏆', color: '#46a758',
    description: 'For startup founders, co-founders, and aspiring entrepreneurs to discuss fundraising, scaling, product-market fit, and more.',
    members: '268.7K', live: '16.2K', tags: ['Art', 'Social', 'Career'], socialProof: 'Join Alicia, Marcus and 2K more',
    photo: require('../../assets/onboarding/communities/founders-club-header.png'),
  },
  {
    id: 'design-circle', name: 'Design Circle', icon: '🎨', color: '#e5486d',
    description: 'For UI/UX designers, product designers, and creatives to share portfolios, get feedback, and discuss tools and trends',
    members: '268.7K', live: '16.2K', tags: ['Art', 'Social', 'Career'], socialProof: 'Join Alicia, Marcus and 2K more',
    photo: require('../../assets/onboarding/communities/design-circle-header.png'),
  },
  {
    id: 'freelancers-network', name: 'Freelancers Network', icon: '💼', color: '#d4a72c',
    description: 'For freelancers across design, dev, writing, and marketing to share gigs, client experiences, and portfolio work.',
    members: '268.7K', live: '16.2K', tags: ['Art', 'Social', 'Career'], socialProof: 'Join Alicia, Marcus and 2K more',
    photo: require('../../assets/onboarding/communities/freelancers-network-header.png'),
  },
  {
    id: 'career-launchpad', name: 'Career Launchpad', icon: '🚀', color: '#0b7a9e',
    description: 'For students and early professionals to ask career advice, find internships, post resumes, and prepare for interviews.',
    members: '268.7K', live: '16.2K', tags: ['Art', 'Social', 'Career'], socialProof: 'Join Alicia, Marcus and 2K more',
    photo: require('../../assets/onboarding/communities/career-launchpad-header.png'),
  },
  {
    id: 'content-creators', name: 'Content Creators', icon: '🎬', color: '#0ea5c6',
    description: 'For writers, influencers, educators, and social media creators to share content strategies, growth tips, and collaborate.',
    members: '268.7K', live: '16.2K', tags: ['Art', 'Social', 'Career'], socialProof: 'Join Alicia, Marcus and 2K more',
    photo: require('../../assets/onboarding/communities/content-creators-header.png'),
  },
  {
    id: 'tech-builders', name: 'Tech Builders', icon: '🛠️', color: '#f97316',
    description: 'For developers, engineers, and technical founders to share coding, frameworks, dev tools, and build-in-public projects.',
    members: '268.7K', live: '16.2K', tags: ['Art', 'Social', 'Career'], socialProof: 'Join Alicia, Marcus and 2K more',
    photo: require('../../assets/onboarding/communities/tech-builders-header.png'),
  },
]
