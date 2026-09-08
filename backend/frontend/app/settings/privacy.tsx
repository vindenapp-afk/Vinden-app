/**
 * Settings · Privacy & Visibility (Figma "Settings - Privacy & Visibility" 5791:16928).
 * Show-on-profile toggles, posts/community/contact visibility, and blocked accounts.
 *   GET/PUT /settings/privacy · GET /settings/blocked · DELETE /users/:id/block
 * Privacy + blocked endpoints are owned by the backend team; GETs fall back to sensible
 * defaults / empty so the screen renders and saves cleanly once those land.
 */
import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useFocusEffect } from 'expo-router';
import { useTheme } from '@shopify/restyle';
import { Box, Text, Tag, Switch, Icon, IconButton } from '@hatch/ui';
import type { Theme } from '@hatch/ui';
import { CircleAvatar } from '@/components/home/CircleAvatar';
import {
  useSettings,
  PROFILE_VISIBILITY_FIELDS,
  DEFAULT_PRIVACY,
  type PrivacySettings,
  type PostsVisibility,
  type CommunityVisibility,
  type ContactVisibility,
  type ProfileVisibilityKey,
  type BlockedUser,
} from '@/lib/settings';

const POSTS_OPTS: { key: PostsVisibility; label: string }[] = [
  { key: 'everyone', label: 'Everyone' },
  { key: 'communities', label: 'Communities only' },
  { key: 'connections', label: 'Connections only' },
];
const COMMUNITY_OPTS: { key: CommunityVisibility; label: string }[] = [
  { key: 'everyone', label: 'Everyone' },
  { key: 'communities', label: 'Communities only' },
  { key: 'connections', label: 'Connections only' },
  { key: 'no_one', label: 'No one' },
];
const CONTACT_OPTS: { key: ContactVisibility; label: string }[] = [
  { key: 'public', label: 'Public' },
  { key: 'connections', label: 'Connections' },
  { key: 'no_one', label: 'No one' },
];

function Segment<T extends string>({ value, options, onChange }: { value: T; options: { key: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <Box flexDirection="row" flexWrap="wrap" gap={2}>
      {options.map((o) => (
        <Tag key={o.key} size="md" selected={value === o.key} onPress={() => onChange(o.key)}>{o.label}</Tag>
      ))}
    </Box>
  );
}

export default function PrivacySettingsScreen() {
  const theme = useTheme<Theme>();
  const { getPrivacy, updatePrivacy, listBlocked, unblockUser } = useSettings();

  const [p, setP] = useState<PrivacySettings>(DEFAULT_PRIVACY);
  const [blocked, setBlocked] = useState<BlockedUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    const [priv, bl] = await Promise.all([
      getPrivacy().catch(() => DEFAULT_PRIVACY),
      listBlocked().catch(() => ({ items: [] as BlockedUser[] })),
    ]);
    setP({ ...DEFAULT_PRIVACY, ...priv, showOnProfile: { ...DEFAULT_PRIVACY.showOnProfile, ...(priv?.showOnProfile ?? {}) } });
    setBlocked(bl.items ?? []);
    setLoading(false);
  }, [getPrivacy, listBlocked]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const toggleField = (k: ProfileVisibilityKey) =>
    setP((prev) => ({ ...prev, showOnProfile: { ...prev.showOnProfile, [k]: !prev.showOnProfile[k] } }));

  const unblock = (u: BlockedUser) => {
    setBlocked((prev) => prev.filter((b) => b.userId !== u.userId));
    unblockUser(u.userId).catch(() => load());
  };

  const save = async () => {
    setSaving(true);
    try {
      await updatePrivacy(p);
      router.back();
    } catch (e: any) {
      Alert.alert('Could not save', e?.message ?? 'Please try again.');
      setSaving(false);
    }
  };

  return (
    <Box flex={1} backgroundColor="bg">
      <SafeAreaView style={{ flex: 1 }} edges={['top']}>
        <Box flexDirection="row" alignItems="center" justifyContent="space-between" paddingHorizontal={2} paddingVertical={1} borderBottomWidth={1} borderColor="border">
          <IconButton name="close" accessibilityLabel="Back" variant="ghost" color="neutral" size={2} onPress={() => router.back()} />
          <Text variant="title">Privacy & Visibility</Text>
          <Pressable onPress={save} disabled={saving} accessibilityRole="button" style={{ paddingRight: 8 }}>
            <Text variant="label" color={saving ? 'textSubtle' : 'accent'}>{saving ? 'Saving…' : 'Update'}</Text>
          </Pressable>
        </Box>

        {loading ? (
          <Box flex={1} alignItems="center" justifyContent="center"><ActivityIndicator color={theme.colors.accent} /></Box>
        ) : (
          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ padding: 16, gap: 20 }}>
            <Box gap={2}>
              <Text variant="bodyStrong">Show on profile</Text>
              {PROFILE_VISIBILITY_FIELDS.map((f) => (
                <Box key={f.key} flexDirection="row" alignItems="center" justifyContent="space-between" paddingVertical={1}>
                  <Text variant="body">{f.label}</Text>
                  <Switch checked={p.showOnProfile[f.key]} onValueChange={() => toggleField(f.key)} accessibilityLabel={`Show ${f.label} on profile`} />
                </Box>
              ))}
            </Box>

            <Box gap={2}>
              <Text variant="bodyStrong">Posts visibility</Text>
              <Segment value={p.postsVisibility} options={POSTS_OPTS} onChange={(v) => setP((s) => ({ ...s, postsVisibility: v }))} />
            </Box>

            <Box gap={2}>
              <Text variant="bodyStrong">Joined Community visibility</Text>
              <Segment value={p.communityVisibility} options={COMMUNITY_OPTS} onChange={(v) => setP((s) => ({ ...s, communityVisibility: v }))} />
            </Box>

            <Box gap={2}>
              <Text variant="bodyStrong">Contact visibility</Text>
              <Segment value={p.contactVisibility} options={CONTACT_OPTS} onChange={(v) => setP((s) => ({ ...s, contactVisibility: v }))} />
            </Box>

            <Box gap={2}>
              <Text variant="bodyStrong">Blocked Accounts</Text>
              {blocked.length === 0 ? (
                <Text variant="caption" color="textMuted">You haven’t blocked anyone.</Text>
              ) : (
                blocked.map((u) => (
                  <Box key={u.userId} flexDirection="row" alignItems="center" gap={3} paddingVertical={2}>
                    <CircleAvatar size={40} name={u.name ?? '?'} uri={u.avatarUrl ?? undefined} />
                    <Box flex={1}>
                      <Text variant="bodyStrong" numberOfLines={1}>{u.name ?? 'User'}</Text>
                      {u.headline ? <Text variant="caption" color="textMuted" numberOfLines={1}>{u.headline}</Text> : null}
                    </Box>
                    <Switch checked onValueChange={() => unblock(u)} accessibilityLabel={`Unblock ${u.name ?? 'user'}`} />
                  </Box>
                ))
              )}
            </Box>
            <Box height={8} />
          </ScrollView>
        )}
      </SafeAreaView>
    </Box>
  );
}
