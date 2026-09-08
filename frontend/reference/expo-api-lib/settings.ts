/**
 * Settings — wired to the settings module.
 *   GET/PUT /settings/notifications        → notification toggles
 *   GET/PUT /settings/interests            → interests (PUT REPLACES the set)
 *   DELETE  /settings/interests/:topicName → drop one interest
 *   PUT     /settings/journey              → journey point
 *   GET/PUT /settings/account              → mobile, country code, language, location
 *   GET/PUT /settings/privacy              → visibility toggles (enforced on profile reads)
 *   GET     /settings/blocked              → blocked users (DELETE /users/:id/block to undo)
 *   POST    /settings/account/export       → request data export (Data & Legal)
 *   POST    /settings/account/delete[/cancel] → account deletion (Advanced)
 *
 * Backend-blocked settings categories (no endpoints): Integrations, Billing & Payments,
 * Campus Representative — surfaced in the hub but flagged as unavailable.
 */
import { useCallback, useMemo } from 'react';
import { useApiClient } from './api';

export type NotificationSettings = {
  allEnabled: boolean;
  newFollowers: boolean;
  newConnections: boolean;
  mentions: boolean;
  messages: boolean;
  events: boolean;
};

export const NOTIFICATION_TOGGLES: { key: keyof Omit<NotificationSettings, 'allEnabled'>; label: string; hint: string }[] = [
  { key: 'newFollowers', label: 'New followers', hint: 'When someone follows you' },
  { key: 'newConnections', label: 'Connections', hint: 'Requests and accepted connections' },
  { key: 'mentions', label: 'Mentions', hint: 'When someone @mentions you' },
  { key: 'messages', label: 'Messages', hint: 'New direct messages' },
  { key: 'events', label: 'Events', hint: 'Reminders and updates for events' },
];

// ---- Account ----
export type AccountSettings = {
  email: string | null;
  mobile: string | null;
  countryCode: string | null;
  displayLanguage: string | null;
  location: string | null;
};

// ---- Privacy & Visibility ----
export type ProfileVisibilityKey = 'email' | 'phone' | 'location' | 'school' | 'companies';
export const PROFILE_VISIBILITY_FIELDS: { key: ProfileVisibilityKey; label: string }[] = [
  { key: 'email', label: 'Email' },
  { key: 'phone', label: 'Phone No' },
  { key: 'location', label: 'Location' },
  { key: 'school', label: 'School' },
  { key: 'companies', label: 'Companies' },
];
export type PostsVisibility = 'everyone' | 'communities' | 'connections';
export type CommunityVisibility = 'everyone' | 'communities' | 'connections' | 'no_one';
export type ContactVisibility = 'public' | 'connections' | 'no_one';
export type PrivacySettings = {
  showOnProfile: Record<ProfileVisibilityKey, boolean>;
  postsVisibility: PostsVisibility;
  communityVisibility: CommunityVisibility;
  contactVisibility: ContactVisibility;
};
export const DEFAULT_PRIVACY: PrivacySettings = {
  showOnProfile: { email: false, phone: false, location: true, school: true, companies: true },
  postsVisibility: 'everyone',
  communityVisibility: 'everyone',
  contactVisibility: 'connections',
};

// ---- Communities & Feed ----
export const JOURNEY_POINTS = ['Founder', 'Aspiring Founder', 'Operator', 'Student', 'Investor', 'Other'];
export const INTEREST_TOPICS = [
  'Startups', 'Product Design', 'Web Development', 'Freelancing', 'Content Creation', 'AI/ML', 'UI/UX',
  'Marketing', 'Career Growth', 'Networking', 'Community Building', 'Storytelling', 'Personal Branding',
  'Investing', 'No-code Tools', 'Pitching & Decks',
];

export type BlockedUser = { userId: string; name: string | null; headline: string | null; avatarUrl: string | null };

export function useSettings() {
  const { get, put, post, delete: del } = useApiClient();

  const getNotifications = useCallback((): Promise<NotificationSettings> => get('/settings/notifications'), [get]);
  const updateNotifications = useCallback(
    (patch: Partial<NotificationSettings>): Promise<NotificationSettings> => put('/settings/notifications', patch),
    [put],
  );
  const updateInterests = useCallback(
    (topics: string[]): Promise<unknown> => put('/settings/interests', { topics }),
    [put],
  );
  const removeInterest = useCallback(
    (topicName: string): Promise<unknown> => del(`/settings/interests/${encodeURIComponent(topicName)}`),
    [del],
  );
  // Account — email is Clerk-owned and read-only; the rest persist on User.
  const getAccount = useCallback((): Promise<AccountSettings> => get('/settings/account'), [get]);
  const updateAccount = useCallback(
    (body: Partial<AccountSettings>): Promise<unknown> => put('/settings/account', body),
    [put],
  );

  // Privacy & Visibility. showOnProfile.{location,school,companies} are enforced
  // in GET /profiles/:username; posts/community/contact visibility persist but
  // are not yet applied to feed queries.
  const getPrivacy = useCallback((): Promise<PrivacySettings> => get('/settings/privacy'), [get]);
  const updatePrivacy = useCallback(
    (body: Partial<PrivacySettings>): Promise<unknown> => put('/settings/privacy', body),
    [put],
  );
  const listBlocked = useCallback((): Promise<{ items: BlockedUser[] }> => get('/settings/blocked'), [get]);
  const unblockUser = useCallback((userId: string): Promise<unknown> => del(`/users/${userId}/block`), [del]);

  // Communities & Feed.
  const getInterests = useCallback((): Promise<{ topics: string[]; journeyPoint: string | null }> => get('/settings/interests'), [get]);
  const updateJourney = useCallback((journeyPoint: string): Promise<unknown> => put('/settings/journey', { journeyPoint }), [put]);

  const exportAccountData = useCallback((): Promise<unknown> => post('/settings/account/export', {}), [post]);
  const requestAccountDeletion = useCallback((): Promise<unknown> => post('/settings/account/delete', {}), [post]);
  const cancelAccountDeletion = useCallback((): Promise<unknown> => post('/settings/account/delete/cancel', {}), [post]);

  return useMemo(
    () => ({
      getNotifications, updateNotifications, updateInterests, removeInterest,
      exportAccountData, requestAccountDeletion, cancelAccountDeletion,
      getAccount, updateAccount, getPrivacy, updatePrivacy, listBlocked, unblockUser,
      getInterests, updateJourney,
    }),
    [
      getNotifications, updateNotifications, updateInterests, removeInterest,
      exportAccountData, requestAccountDeletion, cancelAccountDeletion,
      getAccount, updateAccount, getPrivacy, updatePrivacy, listBlocked, unblockUser,
      getInterests, updateJourney,
    ],
  );
}
