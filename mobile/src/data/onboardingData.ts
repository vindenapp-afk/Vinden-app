// Ported from frontend/src/data/mockData.js (the subset onboarding needs).

export const PRESET_AVATARS = [
  '#6366F1', '#8B5CF6', '#3B82F6', '#22C55E', '#F97316', '#EC4899',
  '#F43F5E', '#EAB308', '#F59E0B', '#0EA5E9', '#16A34A', '#14B8A6',
].map((color, i) => ({ id: `avatar-${i}`, color }))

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
  'Databases', 'Card Games', 'Cosplay', 'Roleplaying', 'Puzzles',
  'Stargazing', 'Astronomy', 'Birdwatching', 'Hiking', 'Camping', 'Fishing',
  'Gardening', 'Woodworking', 'Pottery', 'Knitting',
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
export const ONBOARDING_COMMUNITIES = [
  { id: 'founders-club', name: 'Founders Club', description: 'For startup founders, co-founders, and aspiring entrepreneurs to discuss fundraising, scaling, product-market fit, and more.', members: '20.2K members', color: '#22C55E' },
  { id: 'design-circle', name: 'Design Circle', description: 'For UX/UI designers, product designers, and creatives who love feedback, inspiration, and design chats.', members: '28.3K members', color: '#F43F5E' },
  { id: 'freelancers-network', name: 'Freelancers Network', description: 'For freelancers across design, dev, writing, and marketing to swap client tips, gigs, and portfolio feedback.', members: '20.7K members', color: '#F59E0B' },
  { id: 'career-launchpad', name: 'Career Launchpad', description: 'For professionals and job seekers to talk interviews, resumes, career switches, and growth strategies.', members: '41.2K members', color: '#3B82F6' },
  { id: 'tech-builders', name: 'Tech Builders', description: 'For developers, engineers, and technical founders to talk shop about code, architecture, and tools.', members: '52.0K members', color: '#14B8A6' },
]
