/**
 * Send — "Send To Users". Figma 4609:27844 (frame 4609:27762).
 * A search header (back + search field) over a scrollable list of your connections; each row
 * is a compact person (avatar + name + headline) with a Send button that flips to "Sent".
 *   GET /connections?state=accepted
 * When opened with a `postId` (from a post's "Send" action), tapping Send shares the post
 * into a direct message: startDirect(userId) → sendMessage(post link). Without a postId it
 * just opens the message composer.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, TextInput } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';
import { useTheme } from '@shopify/restyle';
import { Box, Text, Button, Icon } from '@hatch/ui';
import type { Theme } from '@hatch/ui';
import { CircleAvatar } from '@/components/home/CircleAvatar';
import { useConnections, connectionName } from '@/lib/connections';
import { useMessages } from '@/lib/messages';

type Contact = { id: string; name: string; headline: string; avatarUrl?: string; username?: string };

export default function SendScreen() {
  const theme = useTheme<Theme>();
  const { list } = useConnections();
  const { startDirect, sendMessage } = useMessages();
  const params = useLocalSearchParams<{ postId?: string }>();
  const postId = params.postId ? String(params.postId) : null;
  const [query, setQuery] = useState('');
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [loading, setLoading] = useState(true);
  const [sent, setSent] = useState<Record<string, boolean>>({});
  const [sendingId, setSendingId] = useState<string | null>(null);
  const q = query.trim().toLowerCase();

  // Share the post into a DM with this connection (or open the composer if there's no post).
  const sendTo = useCallback(
    async (c: Contact) => {
      if (!postId) {
        router.push('/messages/new');
        return;
      }
      if (sent[c.id] || sendingId) return;
      setSendingId(c.id);
      try {
        const conversationId = await startDirect(c.id);
        await sendMessage(conversationId, `https://hatch.app/post/${postId}`);
        setSent((s) => ({ ...s, [c.id]: true }));
      } catch (e: any) {
        Alert.alert('Could not send', e?.message ?? 'Please try again.');
      } finally {
        setSendingId(null);
      }
    },
    [postId, sent, sendingId, startDirect, sendMessage],
  );

  const load = useCallback(async () => {
    try {
      const res = await list('accepted');
      setContacts(
        (res.connections ?? [])
          .map((c) => c.user)
          .filter((u): u is NonNullable<typeof u> => !!u)
          .map((u) => ({
            id: u.id,
            name: connectionName(u),
            headline: u.headline ?? '',
            avatarUrl: u.avatarUrl ?? undefined,
            username: u.username ?? undefined,
          })),
      );
    } catch {
      setContacts([]);
    } finally {
      setLoading(false);
    }
  }, [list]);

  useEffect(() => {
    load();
  }, [load]);

  const results = useMemo(
    () =>
      q
        ? contacts.filter(
            (c) => c.name.toLowerCase().includes(q) || c.headline.toLowerCase().includes(q),
          )
        : contacts,
    [q, contacts],
  );

  return (
    <Box flex={1} backgroundColor="bg">
      <SafeAreaView style={{ flex: 1 }} edges={['top', 'bottom']}>
        {/* Header */}
        <Box flexDirection="row" alignItems="center" gap={2} paddingHorizontal={2} paddingVertical={2}>
          <Pressable onPress={() => router.back()} hitSlop={8} accessibilityRole="button" accessibilityLabel="Back">
            <Box width={32} height={32} alignItems="center" justifyContent="center">
              <Icon name="chevronLeft" size="lg" color="text" />
            </Box>
          </Pressable>
          <Box
            flex={1}
            flexDirection="row"
            alignItems="center"
            gap={2}
            backgroundColor="surfaceHover"
            borderRadius="full"
            paddingHorizontal={3}
            style={{ height: 40 }}
          >
            <Icon name="search" size="md" color="textSubtle" />
            <TextInput
              placeholder="Search people"
              placeholderTextColor={theme.colors.textSubtle}
              value={query}
              onChangeText={setQuery}
              accessibilityLabel="Search people"
              style={{ flex: 1, fontSize: 16, color: theme.colors.text, padding: 0 }}
            />
          </Box>
        </Box>

        <Box paddingHorizontal={4} paddingBottom={2}>
          <Text variant="title">Send to</Text>
        </Box>

        {loading ? (
          <Box flex={1} alignItems="center" justifyContent="center">
            <ActivityIndicator color={theme.colors.accent} />
          </Box>
        ) : results.length === 0 ? (
          <Box flex={1} alignItems="center" justifyContent="center" gap={2} padding={6}>
            <Icon name="user" size="lg" color="textSubtle" />
            <Text variant="body" color="textMuted" style={{ textAlign: 'center' }}>
              {query ? 'No matches.' : 'Connect with people to send them posts.'}
            </Text>
          </Box>
        ) : (
          <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
            {results.map((c) => (
              <Box key={c.id} flexDirection="row" alignItems="center" gap={3} paddingHorizontal={4} paddingVertical={2}>
                <CircleAvatar size={40} name={c.name} uri={c.avatarUrl} online />
                <Box flex={1}>
                  <Text variant="bodyStrong" numberOfLines={1}>{c.name}</Text>
                  {c.headline ? (
                    <Text variant="caption" color="textMuted" numberOfLines={1}>{c.headline}</Text>
                  ) : null}
                </Box>
                <Button
                  variant={sent[c.id] ? 'soft' : 'solid'}
                  color={sent[c.id] ? 'neutral' : 'accent'}
                  size={1}
                  disabled={sent[c.id]}
                  loading={sendingId === c.id}
                  onPress={() => sendTo(c)}
                >
                  {sent[c.id] ? 'Sent' : 'Send'}
                </Button>
              </Box>
            ))}
            <Box height={24} />
          </ScrollView>
        )}
      </SafeAreaView>
    </Box>
  );
}
