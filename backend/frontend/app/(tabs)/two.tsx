/**
 * Profile tab — the current user's profile summary + account entry points.
 * Reads GET /profiles/:me (headline, connections, skills) and hands off to the
 * full profile, the edit modal, the network, companies, and messages.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useFocusEffect } from 'expo-router';
import { useAuth, useUser } from '@clerk/clerk-expo';
import * as ImagePicker from 'expo-image-picker';
import { Box, Text, Button, Tag, Icon, SegmentedControl } from '@hatch/ui';
import type { IconName } from '@hatch/ui';
import { CircleAvatar } from '@/components/home/CircleAvatar';
import { useApiClient } from '@/lib/api';
import { useMediaUpload } from '@/lib/media';
import { useProfile, compactCount, fullName, type ApiProfile } from '@/lib/profile';
import { useUnregisterDevice } from '@/lib/push';
import { useThemeMode, type ThemeMode } from '@/lib/theme/ThemeMode';

function Stat({ value, label, onPress }: { value: string; label: string; onPress?: () => void }) {
  return (
    <Pressable onPress={onPress} disabled={!onPress} accessibilityRole={onPress ? 'button' : undefined} accessibilityLabel={onPress ? label : undefined}>
      <Box alignItems="center" gap={1}>
        <Text variant="heading">{value}</Text>
        <Text variant="caption" color="textMuted">
          {label}
        </Text>
      </Box>
    </Pressable>
  );
}

function NavRow({ icon, label, hint, onPress }: { icon: IconName; label: string; hint?: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label}>
      <Box flexDirection="row" alignItems="center" gap={3} paddingVertical={3} borderBottomWidth={1} borderColor="border">
        <Box width={36} height={36} borderRadius="full" backgroundColor="accentSubtle" alignItems="center" justifyContent="center">
          <Icon name={icon} size="md" color="accent" />
        </Box>
        <Box flex={1}>
          <Text variant="bodyStrong">{label}</Text>
          {hint ? <Text variant="caption" color="textMuted">{hint}</Text> : null}
        </Box>
        <Icon name="chevronRight" size="sm" color="textSubtle" />
      </Box>
    </Pressable>
  );
}

export default function ProfileScreen() {
  const { signOut } = useAuth();
  const { user } = useUser();
  const { mode, setMode } = useThemeMode();
  const { patch } = useApiClient();
  const { uploadPostImage } = useMediaUpload();
  const { me, getProfile } = useProfile();
  const unregisterDevice = useUnregisterDevice();
  const [avatarOverride, setAvatarOverride] = useState<string | undefined>(undefined);
  const [savingAvatar, setSavingAvatar] = useState(false);
  const [myUsername, setMyUsername] = useState<string | null>(null);
  const [profile, setProfile] = useState<ApiProfile | null>(null);

  // The tab is the account home, so re-read on focus: an edit made in the modal
  // (or a connection accepted elsewhere) should be reflected when we come back.
  useFocusEffect(
    useCallback(() => {
      let live = true;
      me()
        .then(async (m) => {
          if (!live) return;
          setMyUsername(m.username);
          if (!m.username) return;
          const p = await getProfile(m.username);
          if (live) setProfile(p);
        })
        .catch(() => {});
      return () => {
        live = false;
      };
    }, [me, getProfile]),
  );

  const u = profile?.user;
  const displayName =
    (u ? fullName(u) : null) || user?.fullName || user?.firstName || user?.username || 'Your profile';
  const subtitle = u?.headline || user?.primaryEmailAddress?.emailAddress || '';
  const avatarUri = avatarOverride ?? u?.avatarUrl ?? user?.imageUrl ?? undefined;
  const skills = u?.skills.map((s) => s.skill) ?? [];

  const editAvatar = async () => {
    if (savingAvatar) return;
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert('Permission needed', 'Allow photo access to change your avatar.');
      return;
    }
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.6,
      base64: true,
    });
    if (res.canceled) return;
    const a = res.assets[0];
    setSavingAvatar(true);
    try {
      // 1. Upload + persist on our user (drives feed/post-detail author avatars).
      const mediaId = await uploadPostImage(
        { uri: a.uri, mimeType: a.mimeType, fileSize: a.fileSize },
        'avatar',
      );
      const updated: { avatarUrl?: string } = await patch('/profiles/me', {
        avatarMediaId: mediaId,
      });
      setAvatarOverride(updated?.avatarUrl ?? a.uri);
      // 2. Also update Clerk so the header/compose/comments (useUser) reflect it.
      if (a.base64 && user) {
        try {
          await user.setProfileImage({
            file: `data:${a.mimeType ?? 'image/jpeg'};base64,${a.base64}`,
          });
          await user.reload();
        } catch {
          /* non-fatal: our DB avatar is already updated */
        }
      }
    } catch (e: any) {
      Alert.alert('Could not update avatar', e?.message ?? 'Please try again.');
    } finally {
      setSavingAvatar(false);
    }
  };

  return (
    <Box flex={1} backgroundColor="bg">
      <SafeAreaView style={{ flex: 1 }} edges={['top']}>
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ padding: 16 }}>
          <Box gap={6}>
            {/* Identity */}
            <Box alignItems="center" gap={3}>
              <Pressable
                onPress={editAvatar}
                accessibilityRole="button"
                accessibilityLabel="Change profile photo"
              >
                <Box>
                  <CircleAvatar size={96} name={displayName} uri={avatarUri} />
                  {/* Camera badge */}
                  <Box
                    position="absolute"
                    alignItems="center"
                    justifyContent="center"
                    width={30}
                    height={30}
                    borderRadius="full"
                    backgroundColor="accent"
                    borderWidth={2}
                    borderColor="bg"
                    style={{ bottom: 0, right: 0 }}
                  >
                    <Icon name="camera" size="sm" color="onAccent" />
                  </Box>
                </Box>
              </Pressable>
              <Box alignItems="center" gap={1}>
                <Text variant="heading">{displayName}</Text>
                {subtitle ? (
                  <Text variant="body" color="textMuted">
                    {subtitle}
                  </Text>
                ) : null}
              </Box>
            </Box>

            {/* Stats */}
            <Box flexDirection="row" justifyContent="space-around">
              <Stat
                value={compactCount(u?.connectionCount ?? 0)}
                label="Connections"
                onPress={() => router.push('/connections')}
              />
              <Stat value={String(u?.experiences.length ?? 0)} label="Experience" />
              <Stat value={String(skills.length)} label="Skills" />
            </Box>

            {/* About */}
            {u?.aboutMe ? (
              <Box gap={2}>
                <Text variant="bodyStrong">About</Text>
                <Text variant="body" color="textMuted">
                  {u.aboutMe}
                </Text>
              </Box>
            ) : null}

            {/* Skills */}
            {skills.length > 0 ? (
              <Box gap={2}>
                <Text variant="bodyStrong">Skills</Text>
                <Box flexDirection="row" flexWrap="wrap" gap={2}>
                  {skills.map((t) => (
                    <Tag key={t} selected>
                      {t}
                    </Tag>
                  ))}
                </Box>
              </Box>
            ) : null}

            {/* Account */}
            <Box gap={2}>
              <Text variant="bodyStrong">Your Hatch</Text>
              <Box>
                <NavRow icon="settings" label="Settings" hint="Notifications, privacy, and more" onPress={() => router.push('/settings')} />
                <NavRow icon="user" label="Network" hint="Requests and connections" onPress={() => router.push('/connections')} />
                <NavRow icon="comment" label="Messages" hint="Your conversations" onPress={() => router.push('/messages')} />
                <NavRow icon="tag" label="Companies" hint="Pages you administer" onPress={() => router.push('/company')} />
                <NavRow icon="bookmark" label="Job preferences" hint="Résumé and what you're open to" onPress={() => router.push('/job/preferences')} />
                <NavRow icon="lock" label="Active sessions" hint="Devices signed in to your account" onPress={() => router.push('/sessions')} />
              </Box>
            </Box>

            {/* Appearance */}
            <Box gap={2}>
              <Text variant="bodyStrong">Appearance</Text>
              <SegmentedControl
                accessibilityLabel="Theme"
                value={mode}
                onChange={(v) => setMode(v as ThemeMode)}
                options={[
                  { value: 'light', label: 'Light' },
                  { value: 'dark', label: 'Dark' },
                  { value: 'system', label: 'System' },
                ]}
              />
              <Text variant="caption" color="textMuted">
                {mode === 'system' ? 'Following your device setting.' : `Always ${mode}.`}
              </Text>
            </Box>

            {/* Actions */}
            <Box gap={3}>
              <Button
                variant="solid"
                color="accent"
                disabled={!myUsername}
                onPress={() => myUsername && router.push({ pathname: '/profile/[username]', params: { username: myUsername } })}
              >
                View full profile
              </Button>
              <Button
                variant="surface"
                color="neutral"
                onPress={() => router.push('/profile/edit')}
              >
                Edit profile
              </Button>
              <Button
                variant="soft"
                color="error"
                onPress={async () => {
                  // Stop this device's pushes before the session goes away.
                  await unregisterDevice();
                  signOut();
                }}
              >
                Sign out
              </Button>
            </Box>
          </Box>
        </ScrollView>
      </SafeAreaView>
    </Box>
  );
}
