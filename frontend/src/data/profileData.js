// Mock/static data for the Profile section (own profile, viewing a
// connection's profile, and viewing a stranger's profile). No network calls.

export const SELF_PROFILE = {
  id: 'me',
  relationship: 'self',
  name: 'Jizan K',
  handle: '@jizansanu',
  badges: ['crown', 'shield', 'verified'],
  roleLine: 'Student at IIT Mumbai',
  school: 'IIT Mumbai',
  company: 'Google',
  location: 'Bengaluru, Karnataka, India',
  cover: 'linear-gradient(135deg,#BE185D,#4338CA 45%,#1D4ED8)',
  avatarColor: '#996206',
  connectionsCount: '1.2K',
  connectionAvatars: ['#EC4899', '#0EA5E9', '#22C55E'],
  aboutMe:
    "Passionate product designer with a knack for creating user-centric solutions. With over 5 years of experience in the tech industry, I specialize in crafting intuitive interfaces that enhance user experience. Let's connect and explore the future of design together!",
  experience: [
    { role: 'Product Designer', company: 'Bytecover', type: 'Full-time', duration: 'Mar 2024 - Present · 1 yr 5 mos', location: 'Bengaluru, Karnataka, India · On-site', color: '#111827' },
    { role: 'Product Designer', company: 'MyLens AI', type: 'Full-time', duration: 'Mar 2024 - Present · 1 yr 5 mos', location: 'Bengaluru, Karnataka, India · On-site', color: '#4F46E5' },
    { role: 'Product Designer', company: 'Leaavo', type: 'Full-time', duration: 'Mar 2024 - Present · 1 yr 5 mos', location: 'Bengaluru, Karnataka, India · On-site', color: '#16A34A' },
  ],
  education: [
    { school: 'Creative Arts Academy', degree: "Master's Degree · User Experience Design", duration: 'Mar 2024 - Present', description: "Completed my Bachelor's degree in Product Innovation at Global Business..." },
    { school: 'Global Business School', degree: 'Bachelor of Product Innovation', duration: 'Mar 2024 - Present', description: "Currently pursuing a Master's degree in User Experience Design at Creative..." },
    { school: 'Tech Innovators Institute', degree: 'Diploma · Computer Science Engineering', duration: 'Mar 2024 - Present', description: 'Earned a Diploma in Computer Science Engineering from Tech Innovators...' },
  ],
  skills: ['Creative Visionary', 'Innovative Creator', 'Design Strategist', 'Design Student', 'Design Investor', 'Tech Enthusiast'],
  socialLinks: { linkedin: 'linkedin.com/in/jizansanu', x: 'x.com/jizansanu', instagram: 'instagram.com/jizansanu' },
  highlights: [
    { id: 'h1', image: 'linear-gradient(135deg,#111827,#4B5563)' },
    { id: 'h2', image: 'linear-gradient(135deg,#7C3AED,#DB2777)' },
  ],
  workPostIds: ['jizan-food-discovery-checkout', 'jizan-college-website-refresh'],
  postIds: ['p1', 'p2'],
  activities: [
    {
      id: 'a1',
      text: "You liked a post in the @DesignCircle community.",
      time: '3 hours ago',
      preview: { type: 'post', postId: 'p2' },
    },
    {
      id: 'a2',
      text: 'You joined the @DesignCircle Community.',
      time: '3 hours ago',
      preview: { type: 'community', name: 'Design Circle', description: 'For UI/UX designers, product designers, and creative professionals to share portfolios, get feedback, and discuss tools and trends.', members: '1.2K Members' },
    },
    {
      id: 'a3',
      text: 'You shared your thoughts on a post in @FoundersClub.',
      time: '1 day ago',
      preview: { type: 'post', postId: 'p1' },
    },
  ],
}

export const OTHER_PROFILES = [
  {
    id: 'rohan-mehta',
    relationship: 'stranger',
    name: 'Rohan Mehta',
    handle: '@rohanmehta',
    badges: [],
    roleLine: 'Student at IIT Mumbai',
    location: 'Bengaluru, Karnataka, India',
    cover: 'linear-gradient(135deg,#7C3AED,#4338CA 45%,#0EA5E9)',
    avatarColor: '#0A75A6',
    connectionsCount: '1.2K',
    connectionAvatars: ['#EC4899', '#F59E0B', '#22C55E'],
    aboutMe:
      "Driven product designer with a broad set of design skills. I strive for excellence in every project, ensuring designs are both beautiful and highly functional. Let's connect and explore the future of design together!",
    experience: [
      { role: 'Product Designer', company: 'Establisher', type: 'Full-time', duration: 'Mar 2024 - Present · 1 yr 5 mos', location: 'Bengaluru, Karnataka, India · On-site', color: '#111827' },
      { role: 'Product Designer', company: 'Metaria AI', type: 'Full-time', duration: 'Mar 2024 - Present · 1 yr 5 mos', location: 'Bengaluru, Karnataka, India · On-site', color: '#4F46E5' },
      { role: 'Product Design?', company: 'Loqvio', type: 'Full-time', duration: 'Mar 2024 - Present · 1 yr 5 mos', location: 'Bengaluru, Karnataka, India · On-site', color: '#16A34A' },
    ],
    education: [
      { school: 'Creative Arts Academy', degree: "Master's Degree · User Experience Design", duration: 'Mar 2024 - Present', description: "Completed my Bachelor's degree in Product Innovation at Global Business..." },
      { school: 'Global Business School', degree: 'Bachelor of Product Innovation', duration: 'Mar 2024 - Present', description: "Currently pursuing a Master's degree in User Experience Design at Creative..." },
    ],
    skills: ['Creative Visionary', 'Innovative Creator', 'Design Strategist', 'Design Student', 'Design Investor', 'Tech Enthusiast'],
    socialLinks: { linkedin: 'linkedin.com/in/rohanmehta', x: 'x.com/rohanmehta', instagram: 'instagram.com/rohanmehta' },
    workPostIds: [],
    postIds: [],
  },
  {
    id: 'ananya-mehta',
    relationship: 'connection',
    name: 'Ananya Mehta',
    handle: '@ananyamehta',
    badges: ['verified'],
    roleLine: 'Founder @ Finwise',
    location: 'Bengaluru, Karnataka, India',
    cover: 'linear-gradient(135deg,#DB2777,#7C3AED 45%,#1D4ED8)',
    avatarColor: '#D21673',
    connectionsCount: '1.2K',
    connectionAvatars: ['#0EA5E9', '#F59E0B', '#22C55E'],
    aboutMe:
      "Founder building Finwise, and picking up product design work on the side — currently exploring checkout and discovery flows for early-stage consumer apps. Always up for swapping notes on UX research.",
    experience: [{ role: 'Founder', company: 'Finwise', type: 'Full-time', duration: 'Jan 2023 - Present · 2 yrs', location: 'Bengaluru, Karnataka, India · Remote', color: '#EC4899' }],
    education: [{ school: 'Global Business School', degree: 'Bachelor of Product Innovation', duration: '2019 - 2023', description: 'Studied product innovation with a focus on early-stage venture design.' }],
    skills: ['Product Strategy', 'Fintech', 'UX Research'],
    socialLinks: { linkedin: 'linkedin.com/in/ananyamehta', x: 'x.com/ananyamehta', instagram: 'instagram.com/ananyamehta' },
    workPostIds: ['redesign-college', 'design-creative'],
    postIds: ['p1'],
  },
]

export function getProfileById(id) {
  if (!id || id === 'me') return SELF_PROFILE
  return OTHER_PROFILES.find((p) => p.id === id) || null
}
