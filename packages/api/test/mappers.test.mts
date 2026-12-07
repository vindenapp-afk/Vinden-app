// View-model mappers and option lists after the jobs-and-work cut: nothing
// may still offer connections, messages, reactions, reposts or the home feed.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mapFeedItemToCard } from '../src/feed.ts'
import {
  NOTIFICATION_TOGGLES,
  POSTS_VISIBILITY,
  COMMUNITY_VISIBILITY,
  CONTACT_VISIBILITY,
  DEFAULT_PRIVACY,
  userDisplayName,
} from '../src/settings.ts'
import { NOTIF_CATEGORIES, notificationRoute } from '../src/notifications.ts'
import { WORK_SCOPES } from '../src/works.ts'
import { MEDIA_KINDS } from '../src/media.ts'
import { VISIBILITY_OPTIONS } from '../src/content.ts'

const workItem = {
  id: 'p1',
  postType: 'work',
  status: 'pending_verification',
  author: { id: 'u1', username: 'ada', firstName: 'Ada', lastName: 'Lovelace', headline: 'Builder', isVerified: true },
  contentText: 'Body',
  title: 'Compiler',
  summary: 'A tiny compiler',
  communityId: 'c1',
  workMeta: { skills: ['ts'], vouchCount: 2 },
  counts: { comment: 3, share: 1, save: 4 },
  isSaved: true,
  createdAt: new Date().toISOString(),
}

test('feed card keeps work fields and counts', () => {
  const card = mapFeedItemToCard(workItem)
  assert.equal(card.name, 'Ada Lovelace')
  assert.equal(card.status, 'pending_verification')
  assert.deepEqual([card.comments, card.shares, card.saves], [3, 1, 4])
  assert.equal(card.isSaved, true)
  assert.equal(card.communityId, 'c1')
  assert.deepEqual(card.workMeta, workItem.workMeta)
})

test('feed card has no removed social fields', () => {
  const card = mapFeedItemToCard({ ...workItem, myReaction: 'like', isReposted: true, connectionState: 'accepted', counts: { like: 9, repost: 2 } }) as Record<string, unknown>
  for (const key of ['likes', 'reposts', 'reaction', 'isReposted', 'connectionState', 'image', 'imageUris']) {
    assert.equal(key in card, false, `card still has ${key}`)
  }
})

test('feed card tolerates a sparse job card', () => {
  const card = mapFeedItemToCard({ id: 'j1', postType: 'job', createdAt: 'nope' })
  assert.equal(card.name, 'Someone')
  assert.equal(card.time, '')
  assert.deepEqual([card.comments, card.saves], [0, 0])
})

test('privacy options never include connections, and defaults are strict', () => {
  for (const list of [POSTS_VISIBILITY, COMMUNITY_VISIBILITY, CONTACT_VISIBILITY]) {
    assert.equal(list.includes('connections'), false)
  }
  assert.deepEqual(CONTACT_VISIBILITY, ['public', 'no_one'])
  assert.equal(DEFAULT_PRIVACY.contactVisibility, 'no_one')
  assert.equal(DEFAULT_PRIVACY.showOnProfile.email, false)
  assert.equal(DEFAULT_PRIVACY.showOnProfile.phone, false)
  assert.deepEqual(VISIBILITY_OPTIONS.map((o) => o.key), ['everyone', 'only_me'])
})

test('notification settings and categories drop messages and connections', () => {
  const keys = NOTIFICATION_TOGGLES.map((t) => t.key)
  assert.equal(keys.includes('messages'), false)
  assert.equal(keys.includes('newConnections'), false)
  assert.deepEqual(NOTIF_CATEGORIES.map((c) => c.key), ['activities', 'mentions'])
  assert.equal(notificationRoute({ entityType: 'connection', entityId: 'x' }), null)
  assert.equal(notificationRoute({ entityType: 'post', entityId: 'p1' }), '/posts/p1')
})

test('work feed scopes and media kinds match the backend', () => {
  assert.deepEqual(WORK_SCOPES.map((s) => s.key), ['discover', 'communities'])
  assert.equal(Object.values(MEDIA_KINDS).some((k) => String(k).startsWith('chat_')), false)
  assert.equal(MEDIA_KINDS.post, 'post_media')
})

test('userDisplayName falls back sensibly', () => {
  assert.equal(userDisplayName({ firstName: 'Grace', lastName: 'Hopper' }), 'Grace Hopper')
  assert.equal(userDisplayName({ username: 'linus' }), 'linus')
  assert.equal(userDisplayName(null), 'Someone')
})
