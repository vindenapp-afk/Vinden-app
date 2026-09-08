/**
 * Connections — the other half of the connect button: incoming requests you can
 * accept or decline, outgoing ones you can withdraw, and your accepted network.
 *   GET /connections?state=pending|accepted · PATCH /connections/:id {action}
 * Rows open the person's profile; the graph is only usable once requests can be
 * answered, so this screen is what makes POST /connections mean anything.
 */
import React, { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useFocusEffect } from 'expo-router';
import { useTheme } from '@shopify/restyle';
import { Box, Text, Icon, IconButton, Button, SegmentedControl } from '@hatch/ui';
import type { Theme } from '@hatch/ui';
import { CircleAvatar } from '@/components/home/CircleAvatar';
import { useConnections, connectionName, type ApiConnection } from '@/lib/connections';

type Tab = 'requests' | 'sent' | 'connections';
const TAB_OPTIONS: { value: Tab; label: string }[] = [
  { value: 'requests', label: 'Requests' },
  { value: 'sent', label: 'Sent' },
  { value: 'connections', label: 'Connections' },
];

const EMPTY: Record<Tab, { icon: 'user' | 'send' | 'check'; title: string; body: string }> = {
  requests: { icon: 'user', title: 'No pending requests', body: 'When someone asks to connect, they show up here.' },
  sent: { icon: 'send', title: 'No requests sent', body: 'Requests you send stay here until they are accepted.' },
  connections: { icon: 'check', title: 'No connections yet', body: 'Connect from someone’s profile to start building your network.' },
};

export default function ConnectionsScreen() {
  const theme = useTheme<Theme>();
  const { list, accept, decline, withdraw } = useConnections();

  const [tab, setTab] = useState<Tab>('requests');
  const [pending, setPending] = useState<ApiConnection[]>([]);
  const [accepted, setAccepted] = useState<ApiConnection[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setError(null);
      const [p, a] = await Promise.all([list('pending'), list('accepted')]);
      setPending(p.connections ?? []);
      setAccepted(a.connections ?? []);
    } catch (e: any) {
      setError(e?.message ?? 'Could not load your connections.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [list]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const data = useMemo(() => {
    if (tab === 'connections') return accepted;
    return pending.filter((c) => (tab === 'requests' ? c.direction === 'incoming' : c.direction === 'outgoing'));
  }, [tab, pending, accepted]);

  const incomingCount = useMemo(() => pending.filter((c) => c.direction === 'incoming').length, [pending]);

  // Each action drops the row locally, then reloads so counts stay truthful.
  const act = async (c: ApiConnection, action: 'accept' | 'decline' | 'withdraw') => {
    if (busy) return;
    setBusy(c.id);
    setPending((prev) => prev.filter((x) => x.id !== c.id));
    try {
      if (action === 'accept') await accept(c.id);
      else if (action === 'decline') await decline(c.id);
      else await withdraw(c.id);
      await load();
    } catch (e: any) {
      setError(e?.message ?? 'That did not go through.');
      await load();
    } finally {
      setBusy(null);
    }
  };

  const openProfile = (c: ApiConnection) => {
    if (!c.user?.username) return;
    router.push({ pathname: '/profile/[username]', params: { username: c.user.username } });
  };

  const renderItem = ({ item }: { item: ApiConnection }) => {
    const name = connectionName(item.user);
    const working = busy === item.id;
    return (
      <Pressable
        onPress={() => openProfile(item)}
        disabled={!item.user?.username}
        accessibilityRole={item.user?.username ? 'button' : undefined}
        accessibilityLabel={`View ${name}'s profile`}
      >
        <Box flexDirection="row" alignItems="center" gap={3} paddingHorizontal={4} paddingVertical={3} borderBottomWidth={1} borderColor="border">
          <CircleAvatar size={48} name={name} uri={item.user?.avatarUrl ?? undefined} />
          <Box flex={1} gap={0.5}>
            <Box flexDirection="row" alignItems="center" gap={1}>
              <Text variant="bodyStrong" numberOfLines={1} style={{ flexShrink: 1 }}>{name}</Text>
              {item.user?.isVerified ? <Icon name="check" size="sm" color="accent" /> : null}
            </Box>
            {item.user?.headline ? (
              <Text variant="caption" color="textMuted" numberOfLines={1}>{item.user.headline}</Text>
            ) : null}
          </Box>

          {working ? (
            <ActivityIndicator color={theme.colors.accent} />
          ) : tab === 'requests' ? (
            <Box flexDirection="row" alignItems="center" gap={2}>
              <Button variant="solid" color="accent" size={1} onPress={() => act(item, 'accept')}>Accept</Button>
              <Button variant="outline" color="neutral" size={1} onPress={() => act(item, 'decline')}>Ignore</Button>
            </Box>
          ) : tab === 'sent' ? (
            <Button variant="soft" color="neutral" size={1} onPress={() => act(item, 'withdraw')}>Withdraw</Button>
          ) : (
            <Icon name="chevronRight" size="sm" color="textSubtle" />
          )}
        </Box>
      </Pressable>
    );
  };

  const empty = EMPTY[tab];

  return (
    <Box flex={1} backgroundColor="bg">
      <SafeAreaView style={{ flex: 1 }} edges={['top']}>
        <Box flexDirection="row" alignItems="center" justifyContent="space-between" paddingHorizontal={2} paddingVertical={1} borderBottomWidth={1} borderColor="border">
          <IconButton name="chevronLeft" accessibilityLabel="Back" variant="ghost" color="neutral" size={2} onPress={() => router.back()} />
          <Text variant="title">Network</Text>
          <Box width={40} />
        </Box>

        <Box paddingHorizontal={4} paddingVertical={3}>
          <SegmentedControl
            accessibilityLabel="Connection list"
            value={tab}
            onChange={(v) => setTab(v as Tab)}
            options={TAB_OPTIONS.map((o) => ({
              value: o.value,
              label: o.value === 'requests' && incomingCount > 0 ? `${o.label} (${incomingCount})` : o.label,
            }))}
          />
        </Box>

        {error ? (
          <Box paddingHorizontal={4} paddingBottom={2}>
            <Text variant="caption" color="dangerText">{error}</Text>
          </Box>
        ) : null}

        <FlatList removeClippedSubviews={false}
          data={data}
          keyExtractor={(c) => c.id}
          renderItem={renderItem}
          contentContainerStyle={data.length === 0 ? { flexGrow: 1 } : undefined}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} tintColor={theme.colors.accent} />}
          showsVerticalScrollIndicator={false}
          ListEmptyComponent={
            loading ? (
              <Box flex={1} alignItems="center" justifyContent="center" paddingVertical={10}>
                <ActivityIndicator color={theme.colors.accent} />
              </Box>
            ) : (
              <Box flex={1} alignItems="center" justifyContent="center" gap={2} padding={8}>
                <Icon name={empty.icon} size="lg" color="textSubtle" />
                <Text variant="title" style={{ textAlign: 'center' }}>{empty.title}</Text>
                <Text variant="body" color="textMuted" style={{ textAlign: 'center' }}>{empty.body}</Text>
              </Box>
            )
          }
        />
      </SafeAreaView>
    </Box>
  );
}
