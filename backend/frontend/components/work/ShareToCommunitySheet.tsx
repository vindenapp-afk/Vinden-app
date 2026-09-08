/**
 * ShareToCommunitySheet — cross-post a work into the communities you belong to.
 * Wires `POST /works/:postId/share { communityIds }` (≤5 per call), which was the
 * one Work↔Communities seam with a backend but no UI.
 *
 * Only communities you're a member of can receive a share, so the list comes from
 * GET /communities/mine; the server still re-checks membership and posting access
 * and answers per-community, so a partial failure is reported rather than swallowed.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@shopify/restyle';
import { Box, Text, Button, Icon } from '@hatch/ui';
import type { Theme } from '@hatch/ui';
import { useCommunities } from '@/lib/communities';
import { useWorks } from '@/lib/works';

/** Matches the server's shareWorkSchema cap. */
const MAX_TARGETS = 5;

export function ShareToCommunitySheet({
  visible,
  postId,
  onClose,
  onShared,
}: {
  visible: boolean;
  postId: string;
  onClose: () => void;
  onShared?: () => void;
}) {
  const theme = useTheme<Theme>();
  const { listMine } = useCommunities();
  const { shareToCommunities } = useWorks();

  const [communities, setCommunities] = useState<{ id: string; name: string }[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [sharing, setSharing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setSelected([]);
    setError(null);
    setDone(false);
    setLoading(true);
    listMine()
      .then((res) => setCommunities(res.communities.map((c) => ({ id: c.id, name: c.name }))))
      .catch(() => setCommunities([]))
      .finally(() => setLoading(false));
  }, [visible, listMine]);

  const toggle = (id: string) =>
    setSelected((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : prev.length < MAX_TARGETS ? [...prev, id] : prev,
    );

  const submit = useCallback(async () => {
    if (selected.length === 0 || sharing) return;
    setSharing(true);
    setError(null);
    try {
      await shareToCommunities(postId, selected);
      setDone(true);
      onShared?.();
    } catch (e: any) {
      setError(e?.message ?? 'Could not share this work.');
    } finally {
      setSharing(false);
    }
  }, [selected, sharing, shareToCommunities, postId, onShared]);

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Box flex={1} justifyContent="flex-end" style={{ backgroundColor: 'rgba(0,0,0,0.4)' }}>
        <Pressable
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Dismiss"
          style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}
        />
        <Box backgroundColor="bg" borderTopLeftRadius={6} borderTopRightRadius={6} style={{ maxHeight: '80%' }}>
          <SafeAreaView edges={['bottom']}>
            <Box alignItems="center" paddingTop={3} paddingBottom={2}>
              <Box width={40} height={5} borderRadius="full" backgroundColor="surfaceActive" />
            </Box>

            {done ? (
              <Box alignItems="center" gap={3} paddingHorizontal={6} paddingVertical={8}>
                <Box width={56} height={56} borderRadius="full" backgroundColor="accentSubtle" alignItems="center" justifyContent="center">
                  <Icon name="check" size="lg" color="accent" />
                </Box>
                <Text variant="title" style={{ textAlign: 'center' }}>Shared</Text>
                <Text variant="body" color="textMuted" style={{ textAlign: 'center' }}>
                  This work now appears in {selected.length} {selected.length === 1 ? 'community' : 'communities'}.
                </Text>
                <Button variant="solid" color="accent" size={3} onPress={onClose}>Done</Button>
              </Box>
            ) : (
              <>
                <Box paddingHorizontal={4} paddingBottom={3} borderBottomWidth={1} borderColor="border" gap={1}>
                  <Text variant="title">Share to a community</Text>
                  <Text variant="caption" color="textMuted">Pick up to {MAX_TARGETS} communities you&apos;ve joined.</Text>
                </Box>

                <ScrollView showsVerticalScrollIndicator={false}>
                  {loading ? (
                    <Box alignItems="center" paddingVertical={10}>
                      <ActivityIndicator color={theme.colors.accent} />
                    </Box>
                  ) : communities.length === 0 ? (
                    <Box alignItems="center" gap={2} paddingHorizontal={6} paddingVertical={10}>
                      <Icon name="user" size="lg" color="textSubtle" />
                      <Text variant="body" color="textMuted" style={{ textAlign: 'center' }}>
                        Join a community first — you can only share work into communities you belong to.
                      </Text>
                    </Box>
                  ) : (
                    communities.map((c) => {
                      const on = selected.includes(c.id);
                      return (
                        <Pressable
                          key={c.id}
                          onPress={() => toggle(c.id)}
                          accessibilityRole="checkbox"
                          accessibilityState={{ checked: on }}
                          accessibilityLabel={c.name}
                        >
                          <Box flexDirection="row" alignItems="center" justifyContent="space-between" paddingHorizontal={4} paddingVertical={3}>
                            <Text variant="body" color={on ? 'accent' : 'text'} numberOfLines={1} style={{ flex: 1 }}>{c.name}</Text>
                            {on ? <Icon name="check" size="md" color="accent" /> : null}
                          </Box>
                        </Pressable>
                      );
                    })
                  )}
                </ScrollView>

                <Box paddingHorizontal={4} paddingVertical={3} borderTopWidth={1} borderColor="border" gap={2}>
                  {error ? <Text variant="caption" color="dangerText">{error}</Text> : null}
                  <Button
                    variant="solid"
                    color="accent"
                    size={3}
                    loading={sharing}
                    disabled={selected.length === 0}
                    onPress={submit}
                  >
                    {selected.length > 0 ? `Share (${selected.length})` : 'Share'}
                  </Button>
                </Box>
              </>
            )}
          </SafeAreaView>
        </Box>
      </Box>
    </Modal>
  );
}

export default ShareToCommunitySheet;
