/**
 * Shared mock feed data. Used by the Home feed and the Post Detail (Full View) route until
 * the real feed API is wired (a separate gated step). Not real data.
 */
import type { HomePost } from '@/components/home/HomePostCard';

export const MOCK_POSTS: HomePost[] = [
  {
    id: '1',
    author: { name: 'Ananya Mehta', role: 'Founder @ Finwise' },
    timeAgo: '3 hours ago',
    body: '🚀 Exciting news! We are thrilled to announce the launch of our cutting-edge AI technology that revolutionizes the way founders manage their fundraising pipeline — from first pitch to signed term sheet, all in one place.',
    imageUri: null,
    likes: 250,
    comments: 140,
    reposts: 140,
  },
  {
    id: '2',
    author: { name: 'Marcus Chen', role: 'Staff Engineer @ Vercel' },
    timeAgo: '5 hours ago',
    body: 'Hot take: the best abstraction is the one you did not have to build. Reach for a boring, well-understood tool before a clever new one. Your future on-call self will thank you.',
    likes: 512,
    comments: 88,
    reposts: 41,
  },
  {
    id: '3',
    author: { name: 'Priya Nair', role: 'Community Lead @ Hatch' },
    timeAgo: '1 day ago',
    body: 'Hosted my first community meetup this weekend — 40 people, incredible energy, so many new connections. Community really is the compounding interest of a career. 💚',
    imageUri: null,
    likes: 256,
    comments: 31,
    reposts: 12,
  },
  {
    id: '4',
    author: { name: 'Jordan Lee', role: 'Product Manager @ SaaSly' },
    timeAgo: '2 days ago',
    body: 'Shipping beats perfecting. We cut our onboarding from 9 steps to 4 and activation jumped 30%. Small UX wins compound.',
    likes: 128,
    comments: 14,
    reposts: 6,
  },
];

export function getMockPost(id: string): HomePost | undefined {
  return MOCK_POSTS.find((p) => p.id === id);
}
