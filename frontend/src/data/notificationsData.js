// Mock/static data for the Notifications screen. No network calls.

export const NOTIFICATION_TABS = ['All', 'Activities', 'Connections', 'Events', 'Mentions', 'Updates']

export const NOTIFICATIONS = [
  {
    id: 'n1',
    category: 'Activities',
    time: '3 hours ago',
    segments: [{ text: "You've joined the " }, { text: '@DesignCircle', mention: true }, { text: ' Community.' }],
    preview: {
      type: 'community',
      cover: 'linear-gradient(135deg,#7C3AED,#DB2777)',
      icon: '🎨',
      name: 'Design Circle',
      description:
        'For UI/UX designers, product designers, and creative professionals to share portfolios, get feedback, and discuss tools and trends…',
      memberAvatars: ['#F59E0B', '#EC4899', '#6366F1'],
      memberCountLabel: '1.2K Members',
    },
  },
  {
    id: 'n2',
    category: 'Mentions',
    time: '3 hours ago',
    segments: [
      { text: '@harshideep', mention: true },
      { text: ' mentioned you in a post in ' },
      { text: '@DesignCircle', mention: true },
      { text: '.' },
    ],
    preview: {
      type: 'post',
      author: 'Rajeev Kumar',
      role: 'Co-Founder @ HealthNex',
      time: '1 day ago',
      avatarColor: '#0A75A6',
      text: "🚀 Exciting News! 🎉 We're thrilled to announce the launch of our cutting-edge AI technology that revolutionizes the way we screen early-stage diagnostics…",
      image: 'linear-gradient(135deg,#374151,#111827)',
    },
  },
  {
    id: 'n3',
    category: 'Activities',
    time: '5 hours ago',
    segments: [
      { text: '@jizansanu', mention: true },
      { text: ' liked your post in ' },
      { text: '@DesignCircle', mention: true },
      { text: '.' },
    ],
    preview: {
      type: 'post',
      author: 'Rajeev Kumar',
      role: 'Co-Founder @ HealthNex',
      time: '1 day ago',
      avatarColor: '#0A75A6',
      text: "🚀 Exciting News! 🎉 We're thrilled to announce the launch of our cutting-edge AI technology that revolutionizes the way we screen early-stage diagnostics…",
      image: 'linear-gradient(135deg,#374151,#111827)',
    },
  },
  {
    id: 'n4',
    category: 'Connections',
    time: '20 hours ago',
    segments: [{ text: 'Karthik K', mention: true }, { text: ' accepted your connection request.' }],
    avatarColor: '#0A75A6',
    preview: null,
  },
  {
    id: 'n5',
    category: 'Events',
    time: '3 hours ago',
    segments: [{ text: "You're in! 'Pitch Practice with VCs' is added to your calendar." }],
    preview: {
      type: 'event',
      dateLine: 'Wed, 29 Oct, 6:30 PM - 7:30 PM',
      title: 'Mastering Pitch Decks',
      host: 'Founders Club',
      attendeeAvatars: ['#6366F1', '#EC4899', '#22C55E'],
      attendeesLabel: '+1.2K',
    },
  },
  {
    id: 'n6',
    category: 'Events',
    time: '3 hours ago',
    segments: [{ text: 'Reminder: ', highlight: true }, { text: "'Gen Z Branding Workshop' starts in 30 minutes." }],
    preview: {
      type: 'event',
      dateLine: 'Wed, 29 Oct, 6:30 PM - 7:30 PM',
      title: 'Gen Z Branding Workshop',
      host: 'Content Creators',
      attendeeAvatars: ['#F59E0B', '#0EA5E9', '#EC4899'],
      attendeesLabel: '+860',
    },
  },
  {
    id: 'n7',
    category: 'Updates',
    time: '1 day ago',
    segments: [{ text: 'Your work ' }, { text: '"Redesigning the College Website"', mention: true }, { text: ' passed peer verification.' }],
    preview: null,
    avatarColor: '#167F3D',
  },
]
