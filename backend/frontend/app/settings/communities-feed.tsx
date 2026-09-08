/**
 * Settings · Communities & Feed (Figma "Settings - Communities & Feed" 5796:18146).
 * Journey point (single) + interests (multi) + feed-algorithm toggles.
 *   GET/PUT /settings/interests · PUT /settings/journey · GET/PUT /settings/notifications
 * The "Feed algorithm" toggles map to the notification-preference flags.
 */
import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useFocusEffect } from 'expo-router';
import { useTheme } from '@shopify/restyle';
import { Box, Text, Tag, Switch, IconButton } from '@hatch/ui';
import type { Theme } from '@hatch/ui';
import { useSettings, JOURNEY_POINTS, INTEREST_TOPICS, NOTIFICATION_TOGGLES, type NotificationSettings } from '@/lib/settings';

export default function CommunitiesFeedScreen() {
  const theme = useTheme<Theme>();
  const { getInterests, updateInterests, updateJourney, getNotifications, updateNotifications } = useSettings();

  const [journey, setJourney] = useState<string | null>(null);
  const [interests, setInterests] = useState<string[]>([]);
  const [notif, setNotif] = useState<NotificationSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    const [ints, n] = await Promise.all([
      getInterests().catch(() => ({ topics: [] as string[], journeyPoint: null })),
      getNotifications().catch(() => null),
    ]);
    setInterests(ints.topics ?? []);
    setJourney(ints.journeyPoint ?? null);
    setNotif(n);
    setLoading(false);
  }, [getInterests, getNotifications]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const toggleInterest = (t: string) =>
    setInterests((prev) => (prev.includes(t) ? prev.filter((x) => x !== t) : [...prev, t]));

  const toggleNotif = (key: keyof NotificationSettings) => setNotif((n) => (n ? { ...n, [key]: !n[key] } : n));

  const save = async () => {
    setSaving(true);
    try {
      await Promise.all([
        updateInterests(interests),
        journey ? updateJourney(journey) : Promise.resolve(),
        notif ? updateNotifications(notif) : Promise.resolve(),
      ]);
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
          <Text variant="title">Communities & Feed</Text>
          <Pressable onPress={save} disabled={saving} accessibilityRole="button" style={{ paddingRight: 8 }}>
            <Text variant="label" color={saving ? 'textSubtle' : 'accent'}>{saving ? 'Saving…' : 'Update'}</Text>
          </Pressable>
        </Box>

        {loading ? (
          <Box flex={1} alignItems="center" justifyContent="center"><ActivityIndicator color={theme.colors.accent} /></Box>
        ) : (
          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ padding: 16, gap: 20 }}>
            <Box gap={3}>
              <Text variant="bodyStrong">Select your journey point?</Text>
              <Box flexDirection="row" flexWrap="wrap" gap={2}>
                {JOURNEY_POINTS.map((j) => (
                  <Tag key={j} size="md" selected={journey === j} onPress={() => setJourney(j)}>{j}</Tag>
                ))}
              </Box>
            </Box>

            <Box gap={3}>
              <Text variant="bodyStrong">Choose your interests</Text>
              <Box flexDirection="row" flexWrap="wrap" gap={2}>
                {INTEREST_TOPICS.map((t) => (
                  <Tag key={t} size="md" selected={interests.includes(t)} onPress={() => toggleInterest(t)}>{t}</Tag>
                ))}
              </Box>
            </Box>

            {notif ? (
              <Box gap={2}>
                <Box flexDirection="row" alignItems="center" justifyContent="space-between">
                  <Text variant="bodyStrong">Feed algorithm</Text>
                  <Box flexDirection="row" alignItems="center" gap={2}>
                    <Text variant="label" color="textMuted">All</Text>
                    <Switch checked={notif.allEnabled} onValueChange={() => toggleNotif('allEnabled')} accessibilityLabel="All feed notifications" />
                  </Box>
                </Box>
                {NOTIFICATION_TOGGLES.map((t) => (
                  <Box key={t.key} flexDirection="row" alignItems="center" justifyContent="space-between" paddingVertical={2} style={{ opacity: notif.allEnabled ? 1 : 0.5 }}>
                    <Text variant="body">{t.label}</Text>
                    <Switch checked={notif[t.key]} onValueChange={() => toggleNotif(t.key)} disabled={!notif.allEnabled} accessibilityLabel={t.label} />
                  </Box>
                ))}
              </Box>
            ) : null}
          </ScrollView>
        )}
      </SafeAreaView>
    </Box>
  );
}
