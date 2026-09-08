import { describe, expect, it } from 'vitest'
import { mapFeedItemToCard, timeAgo, authorName, avatarColorFor } from './feed.js'

describe('feed mappers', () => {
  const baseItem = {
    id: 'post-1',
    postType: 'text',
    author: {
      id: 'user-1',
      username: 'anayam',
      firstName: 'Ananya',
      lastName: 'Mehta',
      avatarUrl: 'https://cdn/x.jpg',
      headline: 'Founder @ Finwise',
      isVerified: true,
    },
    contentText: 'Launch day 🚀',
    media: [],
    counts: { like: 12, comment: 3, repost: 1, share: 0, save: 4 },
    myReaction: 'celebrate',
    isSaved: true,
    isReposted: false,
    createdAt: new Date(Date.now() - 60_000).toISOString(),
  }

  it('maps a text post to the PostCard prop shape', () => {
    const card = mapFeedItemToCard(baseItem)
    expect(card).toMatchObject({
      id: 'post-1',
      postType: 'text',
      name: 'Ananya Mehta',
      role: 'Founder @ Finwise',
      text: 'Launch day 🚀',
      image: null,
      likes: 12,
      comments: 3,
      reposts: 1,
      reaction: 'celebrate',
      authorId: 'user-1',
      authorUsername: 'anayam',
      isVerified: true,
      isSaved: true,
      isReposted: false,
    })
    expect(card.time).toMatch(/m ago|just now/)
  })

  it('uses the first media url as the card image', () => {
    const card = mapFeedItemToCard({
      ...baseItem,
      media: [
        { mediaId: 'm1', ordinal: 0, url: 'https://cdn/a.jpg' },
        { mediaId: 'm2', ordinal: 1, url: 'https://cdn/b.jpg' },
      ],
    })
    expect(card.image).toBe('https://cdn/a.jpg')
    expect(card.imageUris).toEqual(['https://cdn/a.jpg', 'https://cdn/b.jpg'])
  })

  it('falls back to username, then a generic label, for the author name', () => {
    expect(authorName({ username: 'solo' })).toBe('solo')
    expect(authorName({})).toBe('Someone')
  })

  it('derives a stable avatar colour from the author id', () => {
    expect(avatarColorFor('user-1')).toBe(avatarColorFor('user-1'))
    expect(avatarColorFor('user-1')).toMatch(/^#[0-9A-F]{6}$/i)
  })

  it('formats relative time', () => {
    expect(timeAgo(new Date().toISOString())).toBe('just now')
    expect(timeAgo(new Date(Date.now() - 3 * 3600_000).toISOString())).toBe('3h ago')
    expect(timeAgo('not-a-date')).toBe('')
  })
})
