// Mock feed data + filter categories for the Home screen.

export const FEED_FILTERS = [
  { id: 'post', label: 'Post' },
  { id: 'short', label: 'Short' },
  { id: 'work', label: 'Work' },
  { id: 'blog', label: 'Blog' },
  { id: 'podcast', label: 'Podcast' },
  { id: 'event', label: 'Event' },
  { id: 'product', label: 'Product' },
]

export const POSTS = [
  {
    id: 'p1',
    name: 'Ananya Mehta',
    role: 'Founder @ Finwise',
    time: '3 hours ago',
    avatarColor: '#5558F0',
    text: "🚀 Exciting News! 🎉 We're thrilled to announce the launch of our cutting-edge AI technology that revolutionizes the way we manage personal finance. Early users are already seeing results.",
    image: 'linear-gradient(135deg,#F59E0B,#EF4444)',
    likes: 250,
    comments: 140,
    reposts: 140,
  },
  {
    id: 'p2',
    name: 'Rajeev Kumar',
    role: 'Co-Founder @ HealthNex',
    time: '1 day ago',
    avatarColor: '#0A75A6',
    text: "🚀 Exciting News! 🎉 We're thrilled to announce the launch of our cutting-edge AI technology that revolutionizes the way we screen early-stage diagnostics for rural clinics.",
    image: 'linear-gradient(135deg,#374151,#111827)',
    likes: 250,
    comments: 140,
    reposts: 140,
  },
  {
    id: 'p3',
    name: 'Priya Sharma',
    role: 'CTO @ Marketly',
    time: '1 day ago',
    avatarColor: '#D21673',
    text: "🚀 Exciting News! 🎉 We're thrilled to announce the launch of our cutting-edge AI technology that revolutionizes the way small teams plan and run campaigns.",
    image: 'linear-gradient(135deg,#F472B6,#F59E0B)',
    likes: 250,
    comments: 140,
    reposts: 140,
  },
  {
    id: 'p4',
    name: 'Aman Verma',
    role: 'Solo Founder @ StartTrack',
    time: '10 hours ago',
    avatarColor: '#167F3D',
    text: "🚀 Exciting News! 🎉 We're thrilled to announce the launch of our cutting-edge AI technology that revolutionizes the way we track startup metrics day to day.",
    image: 'linear-gradient(135deg,#38BDF8,#1D4ED8)',
    likes: 250,
    comments: 140,
    reposts: 140,
  },
  {
    id: 'p5',
    name: 'Aman Verma',
    role: 'Solo Founder @ StartTrack',
    time: '10 hours ago',
    avatarColor: '#167F3D',
    text: "🚀 Exciting News! 🎉 We're thrilled to announce the launch of our cutting-edge AI technology that revolutionizes the way we track startup metrics day to day.",
    image: null,
    likes: 290,
    comments: 140,
    reposts: 140,
  },
]

export function getPostById(id) {
  return POSTS.find((p) => p.id === id)
}
