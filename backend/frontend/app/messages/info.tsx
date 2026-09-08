/**
 * Conversation info — group settings, members, and your own notification prefs.
 *   PATCH  /conversations/:id                        (admin: rename, permissions)
 *   PATCH  /conversations/:id/participants/me        (mute / pin / notif level)
 *   POST   /conversations/:id/participants           (add members)
 *   DELETE /conversations/:id/participants/:userId   (remove — or leave, on yourself)
 *   PATCH  /conversations/:id/participants/:userId/role
 *
 * The inbox has no participant-list endpoint, so the member list is assembled from
 * the thread's hydrated senders — everyone who has spoken. Adding people uses the
 * people search, the same picker as a new DM.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Modal, Pressable, TextInput } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';
import { useTheme } from '@shopify/restyle';
import { Box, Text, Button, Icon, IconButton, SegmentedControl, TextField } from '@hatch/ui';
import type { Theme } from '@hatch/ui';
import { CircleAvatar } from '@/components/home/CircleAvatar';
import { useMessages, rememberPeer, type MessageSender, type NotifLevel } from '@/lib/messages';
import { useSearch, mapPerson, type ApiPerson, type SearchPagedResponse } from '@/lib/search';

export default function ConversationInfoScreen() {
  const theme = useTheme<Theme>();
  const params = useLocalSearchParams<{ id: string; title?: string; type?: string }>();
  const conversationId = String(params.id);
  const isGroup = params.type === 'group' || params.type === 'community';
  const {
    me,
    getMessages,
    patchConversation,
    setMyPrefs,
    addParticipants,
    removeParticipant,
    setParticipantRole,
  } = useMessages();
  const { search } = useSearch();

  const [myId, setMyId] = useState<string | null>(null);
  const [members, setMembers] = useState<MessageSender[]>([]);
  const [loading, setLoading] = useState(true);
  const [title, setTitle] = useState(params.title ? String(params.title) : '');
  const [savingTitle, setSavingTitle] = useState(false);

  const [isMuted, setIsMuted] = useState(false);
  const [isPinned, setIsPinned] = useState(false);
  const [notifLevel, setNotifLevel] = useState<NotifLevel>('all');

  const [addOpen, setAddOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<ApiPerson[]>([]);
  const [searching, setSearching] = useState(false);

  const load = useCallback(async () => {
    try {
      const [mineId, res] = await Promise.all([me().catch(() => null), getMessages(conversationId)]);
      setMyId(mineId);
      // Distinct senders = everyone we can prove is in the conversation.
      const seen = new Map<string, MessageSender>();
      (res.messages ?? []).forEach((m) => {
        if (m.sender && !seen.has(m.sender.id)) seen.set(m.sender.id, m.sender);
      });
      setMembers([...seen.values()]);
      seen.forEach((s) => rememberPeer(s.id, s.name, s.avatarUrl));
    } catch {
      setMembers([]);
    } finally {
      setLoading(false);
    }
  }, [me, getMessages, conversationId]);

  useEffect(() => {
    load();
  }, [load]);

  // People search for the add-members picker.
  useEffect(() => {
    if (!addOpen) return;
    const q = query.trim();
    if (q.length < 2) {
      setResults([]);
      return;
    }
    let cancelled = false;
    setSearching(true);
    const t = setTimeout(() => {
      search(q, 'people')
        .then((res) => !cancelled && setResults(((res as SearchPagedResponse).results ?? []) as ApiPerson[]))
        .catch(() => !cancelled && setResults([]))
        .finally(() => !cancelled && setSearching(false));
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [addOpen, query, search]);

  const savePrefs = async (next: { isMuted?: boolean; isPinned?: boolean; notifLevel?: NotifLevel }) => {
    const prev = { isMuted, isPinned, notifLevel };
    if (next.isMuted !== undefined) setIsMuted(next.isMuted);
    if (next.isPinned !== undefined) setIsPinned(next.isPinned);
    if (next.notifLevel !== undefined) setNotifLevel(next.notifLevel);
    try {
      await setMyPrefs(conversationId, next);
    } catch (e: any) {
      setIsMuted(prev.isMuted);
      setIsPinned(prev.isPinned);
      setNotifLevel(prev.notifLevel);
      Alert.alert('Could not update', e?.message ?? 'Please try again.');
    }
  };

  const saveTitle = async () => {
    if (!title.trim() || savingTitle) return;
    setSavingTitle(true);
    try {
      await patchConversation(conversationId, { title: title.trim() });
      Alert.alert('Renamed', 'Everyone in the group will see the new name.');
    } catch (e: any) {
      Alert.alert('Could not rename', e?.message ?? 'Only admins can rename this group.');
    } finally {
      setSavingTitle(false);
    }
  };

  const addMember = async (p: ApiPerson) => {
    try {
      await addParticipants(conversationId, [p.id]);
      rememberPeer(p.id, mapPerson(p).name, p.avatarUrl);
      setAddOpen(false);
      setQuery('');
      await load();
    } catch (e: any) {
      Alert.alert('Could not add', e?.message ?? 'Please try again.');
    }
  };

  const removeMember = (m: MessageSender) => {
    const isMe = m.id === myId;
    Alert.alert(isMe ? 'Leave group?' : `Remove ${m.name ?? 'member'}?`, undefined, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: isMe ? 'Leave' : 'Remove',
        style: 'destructive',
        onPress: async () => {
          try {
            await removeParticipant(conversationId, m.id);
            if (isMe) {
              router.back();
              router.back(); // out of the thread too
            } else {
              setMembers((prev) => prev.filter((x) => x.id !== m.id));
            }
          } catch (e: any) {
            Alert.alert('Could not remove', e?.message ?? 'Please try again.');
          }
        },
      },
    ]);
  };

  const promote = async (m: MessageSender) => {
    try {
      await setParticipantRole(conversationId, m.id, 'admin');
      Alert.alert('Promoted', `${m.name ?? 'They'} can now manage this group.`);
    } catch (e: any) {
      Alert.alert('Could not promote', e?.message ?? 'Only admins can change roles.');
    }
  };

  const memberOptions = (m: MessageSender) => {
    if (m.id === myId) return removeMember(m);
    Alert.alert(m.name ?? 'Member', undefined, [
      {
        text: 'View profile',
        onPress: () =>
          m.username && router.push({ pathname: '/profile/[username]', params: { username: m.username } }),
      },
      { text: 'Make admin', onPress: () => promote(m) },
      { text: 'Remove from group', style: 'destructive', onPress: () => removeMember(m) },
      { text: 'Cancel', style: 'cancel' },
    ]);
  };

  const headerTitle = useMemo(() => title || (isGroup ? 'Group' : 'Conversation'), [title, isGroup]);

  return (
    <Box flex={1} backgroundColor="bg">
      <SafeAreaView style={{ flex: 1 }} edges={['top']}>
        <Box flexDirection="row" alignItems="center" justifyContent="space-between" paddingHorizontal={2} paddingVertical={1} borderBottomWidth={1} borderColor="border">
          <IconButton name="chevronLeft" accessibilityLabel="Back" variant="ghost" color="neutral" size={2} onPress={() => router.back()} />
          <Text variant="title" numberOfLines={1} style={{ flex: 1, textAlign: 'center' }}>{headerTitle}</Text>
          {isGroup ? (
            <IconButton name="plus" accessibilityLabel="Add members" variant="ghost" color="accent" size={2} onPress={() => setAddOpen(true)} />
          ) : (
            <Box width={40} />
          )}
        </Box>

        {loading ? (
          <Box flex={1} alignItems="center" justifyContent="center">
            <ActivityIndicator color={theme.colors.accent} />
          </Box>
        ) : (
          <FlatList removeClippedSubviews={false}
            data={members}
            keyExtractor={(m) => m.id}
            ListHeaderComponent={
              <Box>
                {/* Rename (admin-only server-side; the error says so if you aren't) */}
                {isGroup ? (
                  <Box paddingHorizontal={4} paddingVertical={4} gap={2} borderBottomWidth={1} borderColor="border">
                    <Text variant="bodyStrong">Group name</Text>
                    <Box flexDirection="row" alignItems="flex-end" gap={2}>
                      <Box flex={1}>
                        <TextField value={title} onChangeText={setTitle} maxLength={120} accessibilityLabel="Group name" />
                      </Box>
                      <Button variant="soft" color="accent" size={2} disabled={!title.trim() || savingTitle} onPress={saveTitle}>
                        {savingTitle ? 'Saving…' : 'Save'}
                      </Button>
                    </Box>
                  </Box>
                ) : null}

                {/* Your prefs */}
                <Box paddingHorizontal={4} paddingVertical={4} gap={3} borderBottomWidth={1} borderColor="border">
                  <Text variant="bodyStrong">Notifications</Text>
                  <SegmentedControl
                    accessibilityLabel="Notification level"
                    value={notifLevel}
                    onChange={(v) => savePrefs({ notifLevel: v as NotifLevel })}
                    options={[
                      { value: 'all', label: 'All messages' },
                      { value: 'mentions', label: 'Mentions only' },
                    ]}
                  />
                  <Pressable onPress={() => savePrefs({ isMuted: !isMuted })} accessibilityRole="switch" accessibilityState={{ checked: isMuted }}>
                    <Box flexDirection="row" alignItems="center" justifyContent="space-between" paddingVertical={2}>
                      <Text variant="body">Mute this conversation</Text>
                      <Icon name={isMuted ? 'check' : 'plus'} size="sm" color={isMuted ? 'accent' : 'textSubtle'} />
                    </Box>
                  </Pressable>
                  <Pressable onPress={() => savePrefs({ isPinned: !isPinned })} accessibilityRole="switch" accessibilityState={{ checked: isPinned }}>
                    <Box flexDirection="row" alignItems="center" justifyContent="space-between" paddingVertical={2}>
                      <Text variant="body">Pin to the top of the inbox</Text>
                      <Icon name={isPinned ? 'check' : 'plus'} size="sm" color={isPinned ? 'accent' : 'textSubtle'} />
                    </Box>
                  </Pressable>
                </Box>

                <Box paddingHorizontal={4} paddingTop={4} paddingBottom={2}>
                  <Text variant="bodyStrong">
                    {isGroup ? 'Members who have posted' : 'In this conversation'}
                  </Text>
                  <Text variant="caption" color="textMuted">
                    Assembled from recent messages — silent members may not be listed.
                  </Text>
                </Box>
              </Box>
            }
            renderItem={({ item }) => (
              <Pressable onPress={() => memberOptions(item)} accessibilityRole="button" accessibilityLabel={item.name ?? 'Member'}>
                <Box flexDirection="row" alignItems="center" gap={3} paddingHorizontal={4} paddingVertical={3} borderBottomWidth={1} borderColor="border">
                  <CircleAvatar size={40} name={item.name ?? '?'} uri={item.avatarUrl ?? undefined} />
                  <Box flex={1}>
                    <Text variant="bodyStrong" numberOfLines={1}>
                      {item.name ?? 'Member'}{item.id === myId ? ' (you)' : ''}
                    </Text>
                    {item.username ? <Text variant="caption" color="textMuted">@{item.username}</Text> : null}
                  </Box>
                  <Icon name="more" size="sm" color="textSubtle" />
                </Box>
              </Pressable>
            )}
            ListFooterComponent={
              isGroup ? (
                <Box padding={4}>
                  <Button
                    variant="soft"
                    color="error"
                    size={2}
                    onPress={() => myId && removeMember({ id: myId, name: 'you', username: null, avatarUrl: null })}
                  >
                    Leave group
                  </Button>
                </Box>
              ) : null
            }
            showsVerticalScrollIndicator={false}
          />
        )}

        {/* Add-members picker */}
        <Modal visible={addOpen} animationType="slide" onRequestClose={() => setAddOpen(false)}>
          <Box flex={1} backgroundColor="bg">
            <SafeAreaView style={{ flex: 1 }} edges={['top']}>
              <Box flexDirection="row" alignItems="center" gap={2} paddingHorizontal={2} paddingVertical={1} borderBottomWidth={1} borderColor="border">
                <IconButton name="close" accessibilityLabel="Cancel" variant="ghost" color="neutral" size={2} onPress={() => setAddOpen(false)} />
                <Box flex={1} flexDirection="row" alignItems="center" gap={2} borderWidth={1} borderColor="border" borderRadius="full" paddingHorizontal={3} paddingVertical={1}>
                  <Icon name="search" size="sm" color="textSubtle" />
                  <TextInput
                    placeholder="Search people"
                    placeholderTextColor={theme.colors.textSubtle}
                    value={query}
                    onChangeText={setQuery}
                    autoFocus
                    autoCapitalize="none"
                    accessibilityLabel="Search people to add"
                    style={{ flex: 1, fontSize: 15, color: theme.colors.text, paddingVertical: 6 }}
                  />
                </Box>
              </Box>
              <FlatList removeClippedSubviews={false}
                data={results}
                keyExtractor={(p) => p.id}
                keyboardShouldPersistTaps="handled"
                renderItem={({ item }) => {
                  const vm = mapPerson(item);
                  return (
                    <Pressable onPress={() => addMember(item)} accessibilityRole="button" accessibilityLabel={`Add ${vm.name}`}>
                      <Box flexDirection="row" alignItems="center" gap={3} paddingHorizontal={4} paddingVertical={3} borderBottomWidth={1} borderColor="border">
                        <CircleAvatar size={40} name={vm.name} uri={item.avatarUrl ?? undefined} />
                        <Box flex={1}>
                          <Text variant="bodyStrong" numberOfLines={1}>{vm.name}</Text>
                          {vm.headline ? <Text variant="caption" color="textMuted" numberOfLines={1}>{vm.headline}</Text> : null}
                        </Box>
                        <Icon name="plus" size="sm" color="accent" />
                      </Box>
                    </Pressable>
                  );
                }}
                ListEmptyComponent={
                  searching ? (
                    <Box padding={8} alignItems="center"><ActivityIndicator color={theme.colors.accent} /></Box>
                  ) : (
                    <Box padding={8} alignItems="center" gap={2}>
                      <Icon name="user" size="lg" color="textSubtle" />
                      <Text variant="body" color="textMuted">Search for someone to add.</Text>
                    </Box>
                  )
                }
              />
            </SafeAreaView>
          </Box>
        </Modal>
      </SafeAreaView>
    </Box>
  );
}
