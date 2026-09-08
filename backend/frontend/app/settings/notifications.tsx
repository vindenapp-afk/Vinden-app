/**
 * Settings · Notifications (Figma "Settings - Notifications" 5791:17166).
 * Master toggle + per-category toggles.  GET/PUT /settings/notifications
 */
import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useFocusEffect } from 'expo-router';
import { useTheme } from '@shopify/restyle';
import { Box, Text, Icon, IconButton, Switch } from '@hatch/ui';
import type { Theme } from '@hatch/ui';
import { useSettings, NOTIFICATION_TOGGLES, type NotificationSettings } from '@/lib/settings';

export default function NotificationSettingsScreen() {
  const theme = useTheme<Theme>();
  const { getNotifications, updateNotifications } = useSettings();
  const [s, setS] = useState<NotificationSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setError(null);
      setS(await getNotifications());
    } catch (e: any) {
      setError(e?.message ?? 'Could not load notification settings.');
    } finally {
      setLoading(false);
    }
  }, [getNotifications]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  // Optimistic toggle with rollback on failure.
  const toggle = (key: keyof NotificationSettings) => {
    if (!s) return;
    const next = { ...s, [key]: !s[key] };
    setS(next);
    updateNotifications({ [key]: next[key] }).catch(() => { setS(s); });
  };

  const Row = ({ label, hint, value, onToggle, disabled }: { label: string; hint?: string; value: boolean; onToggle: () => void; disabled?: boolean }) => (
    <Pressable onPress={disabled ? undefined : onToggle} accessibilityRole="switch" accessibilityState={{ checked: value, disabled }}>
      <Box flexDirection="row" alignItems="center" gap={3} paddingHorizontal={4} paddingVertical={3} borderBottomWidth={1} borderColor="border" style={{ opacity: disabled ? 0.5 : 1 }}>
        <Box flex={1} gap={0.5}>
          <Text variant="bodyStrong">{label}</Text>
          {hint ? <Text variant="caption" color="textMuted">{hint}</Text> : null}
        </Box>
        <Switch checked={value} onValueChange={disabled ? undefined : onToggle} accessibilityLabel={label} disabled={disabled} />
      </Box>
    </Pressable>
  );

  return (
    <Box flex={1} backgroundColor="bg">
      <SafeAreaView style={{ flex: 1 }} edges={['top']}>
        <Box flexDirection="row" alignItems="center" justifyContent="space-between" paddingHorizontal={2} paddingVertical={1} borderBottomWidth={1} borderColor="border">
          <IconButton name="chevronLeft" accessibilityLabel="Back" variant="ghost" color="neutral" size={2} onPress={() => router.back()} />
          <Text variant="title">Notifications</Text>
          <Box width={40} />
        </Box>

        {loading ? (
          <Box flex={1} alignItems="center" justifyContent="center"><ActivityIndicator color={theme.colors.accent} /></Box>
        ) : error || !s ? (
          <Box flex={1} alignItems="center" justifyContent="center" gap={3} padding={6}>
            <Icon name="eyeOff" size="lg" color="textMuted" />
            <Text variant="body" color="textMuted" style={{ textAlign: 'center' }}>{error ?? 'Unavailable.'}</Text>
            <Pressable onPress={load}><Text variant="label" color="accent">Try again</Text></Pressable>
          </Box>
        ) : (
          <ScrollView showsVerticalScrollIndicator={false}>
            <Row label="All notifications" hint="Turn everything on or off" value={s.allEnabled} onToggle={() => toggle('allEnabled')} />
            <Box paddingTop={2} paddingHorizontal={4} paddingBottom={1}>
              <Text variant="caption" color="textSubtle">CATEGORIES</Text>
            </Box>
            {NOTIFICATION_TOGGLES.map((t) => (
              <Row key={t.key} label={t.label} hint={t.hint} value={s[t.key]} onToggle={() => toggle(t.key)} disabled={!s.allEnabled} />
            ))}
          </ScrollView>
        )}
      </SafeAreaView>
    </Box>
  );
}
