/**
 * Settings — ported from frontend/src/services/settings.js. No backend:
 * Integrations, Billing & Payments, Campus Representative (mobile skips
 * these screens entirely, same as web hiding their nav entries).
 * `client` is the object from `useApi()`.
 */
import type { ApiClient } from './client'

export const NOTIFICATION_TOGGLES = [
  { key: 'newFollowers', label: 'New followers', hint: 'When someone follows you' },
  { key: 'newConnections', label: 'Connections', hint: 'Requests and accepted connections' },
  { key: 'mentions', label: 'Mentions', hint: 'When someone @mentions you' },
  { key: 'messages', label: 'Messages', hint: 'New direct messages' },
  { key: 'events', label: 'Events', hint: 'Reminders and updates for events' },
]

export const PROFILE_VISIBILITY_FIELDS = [
  { key: 'email', label: 'Email' },
  { key: 'phone', label: 'Phone No' },
  { key: 'location', label: 'Location' },
  { key: 'school', label: 'School' },
  { key: 'companies', label: 'Companies' },
]

export const POSTS_VISIBILITY = ['everyone', 'communities', 'connections']
export const COMMUNITY_VISIBILITY = ['everyone', 'communities', 'connections', 'no_one']
export const CONTACT_VISIBILITY = ['public', 'connections', 'no_one']

export const DEFAULT_PRIVACY = {
  showOnProfile: { email: false, phone: false, location: true, school: true, companies: true },
  postsVisibility: 'everyone',
  communityVisibility: 'everyone',
  contactVisibility: 'connections',
}

export const JOURNEY_POINTS = ['Founder', 'Aspiring Founder', 'Operator', 'Student', 'Investor', 'Other']
export const INTEREST_TOPICS = [
  'Startups', 'Product Design', 'Web Development', 'Freelancing', 'Content Creation', 'AI/ML', 'UI/UX',
  'Marketing', 'Career Growth', 'Networking', 'Community Building', 'Storytelling', 'Personal Branding',
  'Investing', 'No-code Tools', 'Pitching & Decks',
]

export const getInterests = (client: ApiClient) => client.get('/settings/interests')
export const updateInterests = (client: ApiClient, topics: string[]) => client.put('/settings/interests', { topics })
export const removeInterest = (client: ApiClient, topic: string) => client.del(`/settings/interests/${encodeURIComponent(topic)}`)
export const updateJourney = (client: ApiClient, journeyPoint: string) => client.put('/settings/journey', { journeyPoint })

export const getNotifications = (client: ApiClient) => client.get('/settings/notifications')
export const updateNotifications = (client: ApiClient, patch: Record<string, unknown>) => client.put('/settings/notifications', patch)

export const getAccount = (client: ApiClient) => client.get('/settings/account')
export const updateAccount = (client: ApiClient, body: Record<string, unknown>) => client.put('/settings/account', body)

export const getPrivacy = (client: ApiClient) => client.get('/settings/privacy')
export const updatePrivacy = (client: ApiClient, body: Record<string, unknown>) => client.put('/settings/privacy', body)
export const listBlocked = (client: ApiClient) => client.get('/settings/blocked')

export const exportAccountData = (client: ApiClient) => client.post('/settings/account/export', {})
export const requestAccountDeletion = (client: ApiClient) => client.post('/settings/account/delete', {})
export const cancelAccountDeletion = (client: ApiClient) => client.post('/settings/account/delete/cancel', {})
