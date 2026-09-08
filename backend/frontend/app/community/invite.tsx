/**
 * Invite to community (Figma "Invite" 4865:9683 / "Send Invitation" 7397:23273).
 * Search your connections, multi-select, and send invites.
 *   GET /connections?state=accepted · POST /communities/:id/invites { inviteeIds }
 */
import React, { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useTheme } from '@shopify/restyle';
import { Box, Text, Icon, IconButton, TextField } from '@hatch/ui';
import type { Theme } from '@hatch/ui';
import { CircleAvatar } from '@/components/home/CircleAvatar';
import { useConnections, connectionName, type ConnectionUser } from '@/lib/connections';
import { useCommunities } from '@/lib/communities';

export default function CommunityInviteScreen() {
  const theme = useTheme<Theme>();
  const params = useLocalSearchParams<{ id: string }>();
  const communityId = String(params.id);
  const { list } = useConnections();
  const { sendInvites } = useCommunities();

  const [people, setPeople] = useState<ConnectionUser[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  const load = useCallback(async () => {
    try {
      setError(null);
      const res = await list('accepted');
      setPeople((res.connections ?? []).map((c) => c.user).filter((u): u is ConnectionUser => !!u));
    } catch (e: any) {
      setError(e?.message ?? 'Could not load your connections.');
    } finally {
      setLoading(false);
    }
  }, [list]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return people;
    return people.filter((u) => connectionName(u).toLowerCase().includes(q) || (u.headline ?? '').toLowerCase().includes(q));
  }, [people, query]);

  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });

  const send = async () => {
    if (selected.size === 0 || sending) return;
    setSending(true);
    try {
      await sendInvites(communityId, [...selected]);
      router.back();
    } catch (e: any) {
      setError(e?.message ?? 'Could not send invites.');
      setSending(false);
    }
  };

  const renderRow = ({ item }: { item: ConnectionUser }) => {
    const on = selected.has(item.id);
    return (
      <Pressable onPress={() => toggle(item.id)} accessibilityRole="checkbox" accessibilityState={{ checked: on }}>
        <Box flexDirection="row" alignItems="center" gap={3} paddingHorizontal={4} paddingVertical={3} borderBottomWidth={1} borderColor="border">
          <CircleAvatar size={44} name={connectionName(item)} uri={item.avatarUrl ?? undefined} />
          <Box flex={1} gap={0.5}>
            <Text variant="bodyStrong" numberOfLines={1}>{connectionName(item)}</Text>
            {item.headline ? <Text variant="caption" color="textMuted" numberOfLines={1}>{item.headline}</Text> : null}
          </Box>
          <Box
            width={22}
            height={22}
            borderRadius={2}
            borderWidth={on ? 0 : 1.5}
            borderColor="border"
            backgroundColor={on ? 'accent' : 'surface'}
            alignItems="center"
            justifyContent="center"
          >
            {on ? <Icon name="check" size="sm" color="onAccent" /> : null}
          </Box>
        </Box>
      </Pressable>
    );
  };

  return (
    <Box flex={1} backgroundColor="bg">
      <SafeAreaView style={{ flex: 1 }} edges={['top']}>
        {/* Header: back + search + Invite */}
        <Box flexDirection="row" alignItems="center" gap={2} paddingHorizontal={3} paddingVertical={2} borderBottomWidth={1} borderColor="border">
          <IconButton name="arrowLeft" accessibilityLabel="Back" variant="ghost" color="neutral" size={2} onPress={() => router.back()} />
          <Box flex={1}>
            <TextField placeholder="Search" value={query} onChangeText={setQuery} autoCapitalize="none" accessibilityLabel="Search connections" />
          </Box>
          <Pressable
            onPress={send}
            disabled={selected.size === 0 || sending}
            accessibilityRole="button"
            accessibilityLabel="Send invites"
          >
            <Box paddingHorizontal={4} paddingVertical={2} borderRadius="full" backgroundColor={selected.size === 0 ? 'border' : 'accent'}>
              <Text variant="label" color={selected.size === 0 ? 'textSubtle' : 'onAccent'}>{sending ? '…' : `Invite${selected.size ? ` (${selected.size})` : ''}`}</Text>
            </Box>
          </Pressable>
        </Box>

        <FlatList removeClippedSubviews={false}
          data={filtered}
          keyExtractor={(u) => u.id}
          renderItem={renderRow}
          contentContainerStyle={filtered.length === 0 ? { flexGrow: 1 } : undefined}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          ListEmptyComponent={
            loading ? (
              <Box flex={1} alignItems="center" justifyContent="center" paddingVertical={10}><ActivityIndicator color={theme.colors.accent} /></Box>
            ) : error ? (
              <Box flex={1} alignItems="center" justifyContent="center" gap={3} padding={6}>
                <Icon name="eyeOff" size="lg" color="textMuted" />
                <Text variant="body" color="textMuted" style={{ textAlign: 'center' }}>{error}</Text>
                <Pressable onPress={load}><Text variant="label" color="accent">Try again</Text></Pressable>
              </Box>
            ) : (
              <Box flex={1} alignItems="center" justifyContent="center" gap={2} padding={6}>
                <Icon name="user" size="lg" color="textSubtle" />
                <Text variant="body" color="textMuted" style={{ textAlign: 'center' }}>{query ? 'No matches.' : 'No connections to invite yet.'}</Text>
              </Box>
            )
          }
        />
      </SafeAreaView>
    </Box>
  );
}
