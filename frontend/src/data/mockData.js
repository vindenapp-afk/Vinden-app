// All mock/static data for the frontend-only build. No network calls.

// The 24 illustrated onboarding avatars, exported from Figma as one sprite
// sheet (frontend/public/onboarding-avatars.png, 6 cols x 4 rows) rather than
// 24 separate files. `color` is the swatch's dominant background, kept as a
// fallback (e.g. the picked-avatar ring) and for anywhere a flat color is
// cheaper than the sprite.
const AVATAR_GRID_COLS = 6
const AVATAR_GRID_ROWS = 4
export const PRESET_AVATARS = [
  '#6366F1', '#8B5CF6', '#3B82F6', '#22C55E', '#F97316', '#EC4899',
  '#F43F5E', '#EAB308', '#F59E0B', '#0EA5E9', '#16A34A', '#14B8A6',
  '#DB2777', '#DC2626', '#D97706', '#B91C1C', '#7C3AED', '#DC2626',
  '#F59E0B', '#0891B2', '#059669', '#BE123C', '#7C3AED', '#2563EB',
].map((color, i) => ({
  id: `avatar-${i}`,
  color,
  col: i % AVATAR_GRID_COLS,
  row: Math.floor(i / AVATAR_GRID_COLS),
}))

/** CSS background-image/-size/-position for one sprite cell. */
export function avatarSpriteStyle(col, row) {
  return {
    backgroundImage: 'url(/onboarding-avatars.png)',
    backgroundSize: `${AVATAR_GRID_COLS * 100}% ${AVATAR_GRID_ROWS * 100}%`,
    backgroundPosition: `${(col / (AVATAR_GRID_COLS - 1)) * 100}% ${(row / (AVATAR_GRID_ROWS - 1)) * 100}%`,
  }
}

export const ROLE_OPTIONS = [
  { id: 'student', label: 'Student', emoji: '🎓' },
  { id: 'founder', label: 'Founder', emoji: '🚀' },
  { id: 'professional', label: 'Working Professional', emoji: '💼' },
  { id: 'freelancer', label: 'Freelancer', emoji: '🧑‍💻' },
]

export const INTERESTS = [
  'JavaScript', 'AI Tech', 'New Tech', 'Video Editing', 'Hobbies', 'Python',
  'Data Science', 'Machine Learning', 'Cloud Computing', 'Cybersecurity',
  'Web Development', 'Mobile Development', 'Game Development', 'UI/UX Design',
  'Databases', 'Sci-Fi', 'Fantasy', 'Comics', 'Board Games',
  'Card Games', 'Cosplay', 'Roleplaying', 'Puzzles',
  'Stargazing', 'Astronomy', 'Birdwatching', 'Hiking', 'Camping', 'Fishing',
  'Gardening', 'Woodworking', 'Pottery', 'Knitting',
]

export const CAREER_GOALS = [
  'Learning new skills', 'Looking for opportunities', 'Open to freelance',
  'Networking only', 'Exploring new industries',
]

export const PROJECT_PREFERENCES = ['Short-term', 'Long-term', 'Retainer basis']

// Shared intro + rules shown on every community's About tab (same pattern as
// EVENT_GUIDELINES_INTRO/EVENT_GUIDELINES in eventsData.js) rather than
// duplicating near-identical text on each of the 6 mock communities.
export const COMMUNITY_GUIDELINES_INTRO =
  'To keep this a welcoming space for everyone, please follow these community guidelines when you post, comment, or attend events here.'

export const COMMUNITY_GUIDELINES = [
  'Be respectful — disagreement is fine, personal attacks are not.',
  'Keep posts relevant to the community’s topic.',
  'No spam, self-promotion, or unrelated links.',
  'Protect others’ privacy — don’t share private info without consent.',
  'Report content that breaks these guidelines instead of engaging with it.',
]

// Fixed category options offered when creating a new community.
export const COMMUNITY_CATEGORIES = [
  'Startup', 'Networking', 'Design', 'Feedback', 'Freelance', 'Remote',
  'Career', 'Interviews', 'Content', 'Growth', 'Engineering', 'Product',
]

// Rotating cover gradients + accent colors assigned to newly-created
// communities (same palette family as the seeded ones below).
export const COMMUNITY_COVER_OPTIONS = [
  { color: 'indigo', cover: 'linear-gradient(135deg,#6366F1,#8B5CF6)' },
  { color: 'crimson', cover: 'linear-gradient(135deg,#F43F5E,#F97316)' },
  { color: 'green', cover: 'linear-gradient(135deg,#0EA5E9,#22C55E)' },
  { color: 'amber', cover: 'linear-gradient(135deg,#F59E0B,#EAB308)' },
  { color: 'purple', cover: 'linear-gradient(135deg,#8B5CF6,#EC4899)' },
  { color: 'teal', cover: 'linear-gradient(135deg,#14B8A6,#0EA5E9)' },
]

export const COMMUNITIES = [
  {
    id: 'founders-club',
    name: 'Founders Club',
    icon: '🏆',
    photo: '/communities/founders-club.jpg',
    description: 'For startup founders, co-founders, and aspiring entrepreneurs to discuss fundraising, scaling, product-market fit, and more.',
    members: '203/975',
    memberCountLabel: '20.2K members',
    postsCountLabel: '16.2K posts',
    tags: ['Startup', 'Networking'],
    socialProof: 'Alicia, Marcus and 26 more',
    posts: '18',
    color: 'green',
    cover: 'linear-gradient(135deg,#0EA5E9,#22C55E)',
    creatorId: 'u-marcus',
    createdDate: 'Jan 2024',
    visibility: 'public',
    whoCanPost: 'everyone',
    membersList: [
      { id: 'u-marcus', name: 'Marcus Oduya', avatarColor: '#0A75A6', role: 'Admin' },
      { id: 'u-alicia', name: 'Alicia Grant', avatarColor: '#D21673', role: 'Member' },
      { id: 'u-devon', name: 'Devon Price', avatarColor: '#996206', role: 'Member' },
      { id: 'u-priya', name: 'Priya Nair', avatarColor: '#167F3D', role: 'Member' },
    ],
    postIds: ['p4'],
    eventIds: ['mega-meetup'],
  },
  {
    id: 'design-circle',
    name: 'Design Circle',
    icon: '🎨',
    photo: '/communities/design-circle.jpg',
    description: 'For UX/UI designers, product designers, and creatives who love feedback, inspiration, and design chats.',
    members: '350/975',
    memberCountLabel: '28.3K members',
    postsCountLabel: '19.5K posts',
    tags: ['Design', 'Feedback'],
    socialProof: 'Rosa, Kenji and 31 more',
    posts: '31',
    color: 'crimson',
    cover: 'linear-gradient(135deg,#F43F5E,#F97316)',
    creatorId: 'me',
    createdDate: 'Nov 2023',
    visibility: 'public',
    whoCanPost: 'everyone',
    membersList: [
      { id: 'me', name: 'Jizan K', avatarColor: '#996206', role: 'Admin' },
      { id: 'u-rosa', name: 'Rosa Delgado', avatarColor: '#DA0C30', role: 'Member' },
      { id: 'u-kenji', name: 'Kenji Ito', avatarColor: '#5558F0', role: 'Member' },
      { id: 'ananya-mehta', name: 'Ananya Mehta', avatarColor: '#5558F0', role: 'Member' },
    ],
    postIds: ['p1', 'p2'],
    eventIds: ['ai-smartest-teammate-2', 'ai-runs-on-data'],
  },
  {
    id: 'freelancers-network',
    name: 'Freelancers Network',
    icon: '💼',
    photo: '/communities/freelancers-network.jpg',
    description: 'For freelancers across design, dev, writing, and marketing to swap client tips, gigs, and portfolio feedback.',
    members: '208/975',
    memberCountLabel: '20.7K members',
    postsCountLabel: '15.2K posts',
    tags: ['Freelance', 'Remote'],
    socialProof: 'Devon, Priya and 18 more',
    posts: '24',
    color: 'amber',
    cover: 'linear-gradient(135deg,#F59E0B,#EAB308)',
    creatorId: 'u-devon',
    createdDate: 'Feb 2024',
    visibility: 'public',
    whoCanPost: 'everyone',
    membersList: [
      { id: 'u-devon', name: 'Devon Price', avatarColor: '#996206', role: 'Admin' },
      { id: 'u-priya2', name: 'Priya Sharma', avatarColor: '#D21673', role: 'Member' },
      { id: 'u-leo', name: 'Leo Fischer', avatarColor: '#0E7C70', role: 'Member' },
    ],
    postIds: ['p5'],
    eventIds: [],
  },
  {
    id: 'career-launchpad',
    name: 'Career Launchpad',
    icon: '🚀',
    photo: '/communities/career-launchpad.jpg',
    description: 'For professionals and job seekers to talk interviews, resumes, career switches, and growth strategies.',
    members: '412/975',
    memberCountLabel: '41.2K members',
    postsCountLabel: '35.6K posts',
    tags: ['Career', 'Interviews'],
    socialProof: 'Alicia, Marcus and 26 more',
    posts: '42',
    color: 'blue',
    cover: 'linear-gradient(135deg,#3B82F6,#6366F1)',
    creatorId: 'u-alicia2',
    createdDate: 'Mar 2024',
    visibility: 'public',
    whoCanPost: 'approved',
    membersList: [
      { id: 'u-alicia2', name: 'Alicia Grant', avatarColor: '#0B63F3', role: 'Admin' },
      { id: 'u-marcus2', name: 'Marcus Oduya', avatarColor: '#0A75A6', role: 'Moderator' },
      { id: 'u-ines', name: 'Ines Duarte', avatarColor: '#7D49F5', role: 'Member' },
    ],
    postIds: ['p3'],
    eventIds: [],
  },
  {
    id: 'content-creators',
    name: 'Content Creators',
    icon: '🎥',
    photo: '/communities/content-creators.jpg',
    description: 'For writers, streamers, and video creators to trade content strategy, growth tips, and monetization ideas.',
    members: '190/975',
    memberCountLabel: '19.0K members',
    postsCountLabel: '12.4K posts',
    tags: ['Content', 'Growth'],
    socialProof: 'Sana, Leo and 14 more',
    posts: '15',
    color: 'purple',
    cover: 'linear-gradient(135deg,#8B5CF6,#EC4899)',
    creatorId: 'u-sana',
    createdDate: 'Apr 2024',
    visibility: 'public',
    whoCanPost: 'everyone',
    membersList: [
      { id: 'u-sana', name: 'Sana Iqbal', avatarColor: '#7D49F5', role: 'Admin' },
      { id: 'u-leo2', name: 'Leo Fischer', avatarColor: '#0E7C70', role: 'Member' },
    ],
    postIds: [],
    eventIds: [],
  },
  {
    id: 'tech-builders',
    name: 'Tech Builders',
    icon: '🛠️',
    photo: '/communities/tech-builders.jpg',
    description: 'For developers, engineers, and technical founders to talk shop about code, architecture, and tools.',
    members: '520/975',
    memberCountLabel: '52.0K members',
    postsCountLabel: '38.9K posts',
    tags: ['Engineering', 'Product'],
    socialProof: 'Omar, Ines and 40 more',
    posts: '63',
    color: 'teal',
    cover: 'linear-gradient(135deg,#14B8A6,#0EA5E9)',
    creatorId: 'u-omar',
    createdDate: 'Dec 2023',
    visibility: 'public',
    whoCanPost: 'approved',
    membersList: [
      { id: 'u-omar', name: 'Omar Farouk', avatarColor: '#0E7C70', role: 'Admin' },
      { id: 'u-ines2', name: 'Ines Duarte', avatarColor: '#7D49F5', role: 'Moderator' },
      { id: 'u-sachin', name: 'Sachin Awasthi', avatarColor: '#167F3D', role: 'Member' },
    ],
    postIds: [],
    eventIds: ['llms-unlocked'],
  },
]
