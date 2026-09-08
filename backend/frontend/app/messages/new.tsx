/**
 * New message — search people, then open (or start) a conversation.
 *   GET /search?type=people
 *   POST /conversations {type:'direct', targetUserId} — one tap on a person
 *   POST /conversations {type:'group', title, memberIds} — group mode, ≥1 member
 * Selecting a person seeds the peer-name cache so the inbox/thread show their name.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Pressable, TextInput } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { useTheme } from '@shopify/restyle';
import { Box, Text, Button, Icon, IconButton, TextField } from '@hatch/ui';
import type { Theme } from '@hatch/ui';
import { CircleAvatar } from '@/components/home/CircleAvatar';
import { useSearch, mapPerson, type ApiPerson, type SearchPagedResponse } from '@/lib/search';
import { useMessages, rememberPeer } from '@/lib/messages';

export default function NewMessageScreen() {
  const theme = useTheme<Theme>();
  const { search } = useSearch();
  const { startDirect, startGroup } = useMessages();
  const [query, setQuery] = useState('');
  const [people, setPeople] = useState<ApiPerson[]>([]);
  const [loading, setLoading] = useState(false);
  const [opening, setOpening] = useState<string | null>(null);
  const [groupMode, setGroupMode] = useState(false);
  const [groupTitle, setGroupTitle] = useState('');
  const [selected, setSelected] = useState<ApiPerson[]>([]);
  const [creating, setCreating] = useState(false);
  const debounce = useRef<ReturnType<typeof setTimeout> | null>(null);

  const run = useCallback(
    async (q: string) => {
      if (q.trim().length < 2) {
        setPeople([]);
        setLoading(false);
        return;
      }
      setLoading(true);
      try {
        const res = (await search(q.trim(), 'people')) as SearchPagedResponse;
        setPeople((res.results ?? []) as ApiPerson[]);
      } catch {
        setPeople([]);
      } finally {
        setLoading(false);
      }
    },
    [search],
  );

  useEffect(() => {
    if (debounce.current) clearTimeout(debounce.current);
    debounce.current = setTimeout(() => run(query), 300);
    return () => {
      if (debounce.current) clearTimeout(debounce.current);
    };
  }, [query, run]);

  const toggleSelect = (p: ApiPerson) => {
    setSelected((prev) => (prev.some((x) => x.id === p.id) ? prev.filter((x) => x.id !== p.id) : [...prev, p]));
  };

  const createGroup = async () => {
    if (selected.length === 0 || !groupTitle.trim() || creating) return;
    setCreating(true);
    try {
      selected.forEach((p) => rememberPeer(p.id, mapPerson(p).name, p.avatarUrl));
      const conversationId = await startGroup(groupTitle.trim(), selected.map((p) => p.id));
      router.replace({
        pathname: '/messages/[id]',
        params: { id: conversationId, title: groupTitle.trim(), type: 'group' },
      });
    } catch (e: any) {
      Alert.alert('Could not create group', e?.message ?? 'Please try again.');
      setCreating(false);
    }
  };

  const open = async (p: ApiPerson) => {
    if (groupMode) return toggleSelect(p);
    if (opening) return;
    setOpening(p.id);
    const vm = mapPerson(p);
    rememberPeer(p.id, vm.name, p.avatarUrl);
    try {
      const conversationId = await startDirect(p.id);
      router.replace({
        pathname: '/messages/[id]',
        params: { id: conversationId, title: vm.name, peerId: p.id, type: 'direct' },
      });
    } catch {
      setOpening(null);
    }
  };

  return (
    <Box flex={1} backgroundColor="bg">
      <SafeAreaView style={{ flex: 1 }} edges={['top']}>
        {/* Header + search field */}
        <Box flexDirection="row" alignItems="center" gap={2} paddingHorizontal={2} paddingVertical={1} borderBottomWidth={1} borderColor="border">
          <IconButton name="chevronLeft" accessibilityLabel="Back" variant="ghost" color="neutral" size={2} onPress={() => router.back()} />
          <Box flex={1} flexDirection="row" alignItems="center" gap={2} borderWidth={1} borderColor="border" borderRadius="full" paddingHorizontal={3} paddingVertical={1}>
            <Icon name="search" size="sm" color="textSubtle" />
            <TextInput
              placeholder="Search people"
              placeholderTextColor={theme.colors.textSubtle}
              value={query}
              onChangeText={setQuery}
              autoFocus
              autoCapitalize="none"
              accessibilityLabel="Search people"
              style={{ flex: 1, fontSize: 15, color: theme.colors.text, paddingVertical: 6 }}
            />
          </Box>
          <IconButton
            name={groupMode ? 'close' : 'user'}
            accessibilityLabel={groupMode ? 'Cancel group' : 'New group'}
            variant={groupMode ? 'soft' : 'ghost'}
            color={groupMode ? 'accent' : 'neutral'}
            size={2}
            onPress={() => {
              setGroupMode((g) => !g);
              setSelected([]);
              setGroupTitle('');
            }}
          />
        </Box>

        {/* Group composer */}
        {groupMode ? (
          <Box paddingHorizontal={4} paddingVertical={3} gap={2} borderBottomWidth={1} borderColor="border">
            <TextField
              label="Group name"
              placeholder="e.g. Design crit"
              value={groupTitle}
              onChangeText={setGroupTitle}
              maxLength={120}
              accessibilityLabel="Group name"
            />
            {selected.length > 0 ? (
              <Box flexDirection="row" flexWrap="wrap" gap={2}>
                {selected.map((p) => (
                  <Pressable key={p.id} onPress={() => toggleSelect(p)} accessibilityRole="button" accessibilityLabel={`Remove ${mapPerson(p).name}`}>
                    <Box flexDirection="row" alignItems="center" gap={1} backgroundColor="accentSubtle" borderRadius="full" paddingHorizontal={3} paddingVertical={1}>
                      <Text variant="caption" color="accentText">{mapPerson(p).name}</Text>
                      <Icon name="close" size="sm" color="accent" />
                    </Box>
                  </Pressable>
                ))}
              </Box>
            ) : (
              <Text variant="caption" color="textMuted">Tap people below to add them.</Text>
            )}
            <Button
              variant="solid"
              color="accent"
              size={2}
              disabled={selected.length === 0 || !groupTitle.trim() || creating}
              onPress={createGroup}
            >
              {creating ? 'Creating…' : `Create group${selected.length ? ` (${selected.length})` : ''}`}
            </Button>
          </Box>
        ) : null}

        <FlatList removeClippedSubviews={false}
          data={people}
          keyExtractor={(p) => p.id}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={people.length === 0 ? { flexGrow: 1 } : undefined}
          renderItem={({ item }) => {
            const vm = mapPerson(item);
            return (
              <Pressable onPress={() => open(item)} accessibilityRole="button" accessibilityLabel={`Message ${vm.name}`} disabled={!!opening}>
                <Box flexDirection="row" alignItems="center" gap={3} paddingHorizontal={4} paddingVertical={3} borderBottomWidth={1} borderColor="border" style={{ opacity: opening && opening !== item.id ? 0.5 : 1 }}>
                  <CircleAvatar size={44} name={vm.name} uri={item.avatarUrl ?? undefined} />
                  <Box flex={1} gap={1}>
                    <Box flexDirection="row" alignItems="center" gap={1}>
                      <Text variant="bodyStrong" numberOfLines={1}>{vm.name}</Text>
                      {item.isVerified ? <Icon name="check" size="sm" color="accent" /> : null}
                    </Box>
                    {vm.headline ? <Text variant="caption" color="textMuted" numberOfLines={1}>{vm.headline}</Text> : null}
                  </Box>
                  {opening === item.id ? (
                    <ActivityIndicator color={theme.colors.accent} />
                  ) : groupMode ? (
                    <Icon
                      name={selected.some((p) => p.id === item.id) ? 'check' : 'plus'}
                      size="sm"
                      color={selected.some((p) => p.id === item.id) ? 'accent' : 'textSubtle'}
                    />
                  ) : (
                    <Icon name="chevronRight" size="sm" color="textSubtle" />
                  )}
                </Box>
              </Pressable>
            );
          }}
          ListEmptyComponent={
            loading ? (
              <Box flex={1} alignItems="center" justifyContent="center" paddingVertical={10}>
                <ActivityIndicator color={theme.colors.accent} />
              </Box>
            ) : query.trim().length >= 2 ? (
              <Box flex={1} alignItems="center" justifyContent="center" gap={2} padding={6}>
                <Icon name="search" size="lg" color="textSubtle" />
                <Text variant="body" color="textMuted" style={{ textAlign: 'center' }}>No people match “{query.trim()}”.</Text>
              </Box>
            ) : (
              <Box flex={1} alignItems="center" justifyContent="center" gap={2} padding={6}>
                <Icon name="user" size="lg" color="textSubtle" />
                <Text variant="body" color="textMuted" style={{ textAlign: 'center' }}>Search for someone to start a conversation.</Text>
              </Box>
            )
          }
        />
      </SafeAreaView>
    </Box>
  );
}
