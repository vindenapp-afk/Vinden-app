// Mock/static data for the signed-in user's own profile. No network calls.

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

