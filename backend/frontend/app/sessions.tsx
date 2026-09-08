/**
 * Active sessions — the devices signed in to this account, with revoke.
 *   GET /auth/sessions · DELETE /auth/sessions/:sessionId
 * Sessions live in Clerk, so the rows are Clerk's: status, last active, expiry.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, RefreshControl } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { useTheme } from '@shopify/restyle';
import { Box, Text, Button, Icon, IconButton } from '@hatch/ui';
import type { Theme } from '@hatch/ui';
import { useIdentity, type ApiSession } from '@/lib/identity';

function when(iso: string | number | null): string {
  if (!iso) return 'Unknown';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Unknown';
  const mins = Math.round((Date.now() - d.getTime()) / 60000);
  if (mins < 1) return 'Active now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

export default function SessionsScreen() {
  const theme = useTheme<Theme>();
  const { listSessions, revokeSession } = useIdentity();
  const [sessions, setSessions] = useState<ApiSession[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setError(null);
      const res = await listSessions();
      setSessions(res.sessions ?? []);
    } catch (e: any) {
      setError(e?.message ?? 'Could not load your sessions.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [listSessions]);

  useEffect(() => {
    load();
  }, [load]);

  const revoke = (s: ApiSession) => {
    Alert.alert('Sign out this device?', 'It will need to sign in again to use Hatch.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Sign out',
        style: 'destructive',
        onPress: async () => {
          setBusy(s.id);
          try {
            await revokeSession(s.id);
            await load();
          } catch (e: any) {
            Alert.alert('Could not sign out', e?.message ?? 'Please try again.');
          } finally {
            setBusy(null);
          }
        },
      },
    ]);
  };

  return (
    <Box flex={1} backgroundColor="bg">
      <SafeAreaView style={{ flex: 1 }} edges={['top']}>
        <Box flexDirection="row" alignItems="center" justifyContent="space-between" paddingHorizontal={2} paddingVertical={1} borderBottomWidth={1} borderColor="border">
          <IconButton name="chevronLeft" accessibilityLabel="Back" variant="ghost" color="neutral" size={2} onPress={() => router.back()} />
          <Text variant="title">Active sessions</Text>
          <Box width={40} />
        </Box>

        <FlatList removeClippedSubviews={false}
          data={sessions}
          keyExtractor={(s) => s.id}
          contentContainerStyle={sessions.length === 0 ? { flexGrow: 1 } : undefined}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} tintColor={theme.colors.accent} />}
          showsVerticalScrollIndicator={false}
          ListHeaderComponent={
            sessions.length > 0 ? (
              <Box paddingHorizontal={4} paddingVertical={3}>
                <Text variant="caption" color="textMuted">
                  Devices currently signed in to your account. Revoking one signs it out immediately.
                </Text>
              </Box>
            ) : null
          }
          renderItem={({ item }) => (
            <Box flexDirection="row" alignItems="center" gap={3} paddingHorizontal={4} paddingVertical={3} borderBottomWidth={1} borderColor="border">
              <Box width={40} height={40} borderRadius="full" backgroundColor="accentSubtle" alignItems="center" justifyContent="center">
                <Icon name="lock" size="md" color="accent" />
              </Box>
              <Box flex={1} gap={0.5}>
                <Text variant="bodyStrong" numberOfLines={1}>
                  {item.status === 'active' ? 'Active session' : `Session (${item.status})`}
                </Text>
                <Text variant="caption" color="textMuted">Last active {when(item.lastActiveAt)}</Text>
              </Box>
              {busy === item.id ? (
                <ActivityIndicator color={theme.colors.accent} />
              ) : (
                <Button variant="soft" color="error" size={1} onPress={() => revoke(item)}>Sign out</Button>
              )}
            </Box>
          )}
          ListEmptyComponent={
            loading ? (
              <Box flex={1} alignItems="center" justifyContent="center">
                <ActivityIndicator color={theme.colors.accent} />
              </Box>
            ) : error ? (
              <Box flex={1} alignItems="center" justifyContent="center" gap={3} padding={6}>
                <Icon name="eyeOff" size="lg" color="textMuted" />
                <Text variant="body" color="textMuted" style={{ textAlign: 'center' }}>{error}</Text>
                <Button variant="soft" color="accent" size={2} onPress={load}>Try again</Button>
              </Box>
            ) : (
              <Box flex={1} alignItems="center" justifyContent="center" gap={2} padding={6}>
                <Icon name="lock" size="lg" color="textSubtle" />
                <Text variant="body" color="textMuted">No other active sessions.</Text>
              </Box>
            )
          }
        />
      </SafeAreaView>
    </Box>
  );
}
