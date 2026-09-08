/**
 * Settings — ported from the Expo app's `lib/settings.ts`. See backend
 * src/modules/settings.
 *   GET/PUT /settings/notifications
 *   GET/PUT /settings/interests   ·   DELETE /settings/interests/:topic   ·   PUT /settings/journey
 *   GET/PUT /settings/account     (email is read-only; the rest persist on User)
 *   GET/PUT /settings/privacy     ·   GET /settings/blocked
 *   POST    /settings/account/export
 *   POST    /settings/account/delete   ·   POST /settings/account/delete/cancel
 *
 * No backend: Integrations, Billing & Payments, Campus Representative.
 * `client` is the object from `useApi()`.
 */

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

// ---- requests ----
export const getNotifications = (client) => client.get('/settings/notifications')
export const updateNotifications = (client, patch) => client.put('/settings/notifications', patch)

export const getInterests = (client) => client.get('/settings/interests')
export const updateInterests = (client, topics) => client.put('/settings/interests', { topics })
export const removeInterest = (client, topic) => client.del(`/settings/interests/${encodeURIComponent(topic)}`)
export const updateJourney = (client, journeyPoint) => client.put('/settings/journey', { journeyPoint })

export const getAccount = (client) => client.get('/settings/account')
export const updateAccount = (client, body) => client.put('/settings/account', body)

export const getPrivacy = (client) => client.get('/settings/privacy')
export const updatePrivacy = (client, body) => client.put('/settings/privacy', body)
export const listBlocked = (client) => client.get('/settings/blocked')

export const exportAccountData = (client) => client.post('/settings/account/export', {})
export const requestAccountDeletion = (client) => client.post('/settings/account/delete', {})
export const cancelAccountDeletion = (client) => client.post('/settings/account/delete/cancel', {})
