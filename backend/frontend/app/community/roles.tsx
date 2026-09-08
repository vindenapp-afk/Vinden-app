/**
 * Roles & members editor (Figma "Roles" 7371:5027 + Admin Panel roles list).
 * Lists members with their role; admins reassign roles or remove/ban members.
 *   GET /communities/:id/members · PATCH …/members/:userId/role · DELETE …/members/:userId · POST …/members/:userId/ban
 */
import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Pressable } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useTheme } from '@shopify/restyle';
import { Box, Text, Icon, IconButton } from '@hatch/ui';
import type { Theme } from '@hatch/ui';
import { CircleAvatar } from '@/components/home/CircleAvatar';
import { useCommunities, roleMeta, type ApiCommunityMember, type CommunityRole } from '@/lib/communities';

function memberName(m: ApiCommunityMember): string {
  const u = m.user;
  if (!u) return 'Member';
  return [u.firstName, u.lastName].filter(Boolean).join(' ').trim() || u.username || 'Member';
}

const ROLE_CHOICES: CommunityRole[] = ['admin', 'moderator', 'analyst', 'member'];

export default function CommunityRolesScreen() {
  const theme = useTheme<Theme>();
  const params = useLocalSearchParams<{ id: string }>();
  const communityId = String(params.id);
  const { listMembers, setMemberRole, removeMember, banMember } = useCommunities();

  const [members, setMembers] = useState<ApiCommunityMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setError(null);
      const res = await listMembers(communityId);
      setMembers(res.members ?? []);
    } catch (e: any) {
      setError(e?.message ?? 'Could not load members.');
    } finally {
      setLoading(false);
    }
  }, [listMembers, communityId]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const manage = (m: ApiCommunityMember) => {
    if (!m.user) return;
    const uid = m.user.id;
    const roleButtons = ROLE_CHOICES.filter((r) => r !== m.role).map((r) => ({
      text: `Make ${roleMeta(r).label}`,
      onPress: () => {
        setMembers((prev) => prev.map((x) => (x.user?.id === uid ? { ...x, role: r } : x)));
        setMemberRole(communityId, uid, r).catch(() => load());
      },
    }));
    Alert.alert(memberName(m), 'Manage this member', [
      ...roleButtons,
      {
        text: 'Remove from community',
        style: 'destructive',
        onPress: () => {
          setMembers((prev) => prev.filter((x) => x.user?.id !== uid));
          removeMember(communityId, uid).catch(() => load());
        },
      },
      {
        text: 'Ban member',
        style: 'destructive',
        onPress: () => {
          setMembers((prev) => prev.filter((x) => x.user?.id !== uid));
          banMember(communityId, uid).catch(() => load());
        },
      },
      { text: 'Cancel', style: 'cancel' },
    ]);
  };

  const renderRow = ({ item }: { item: ApiCommunityMember }) => {
    const meta = roleMeta(item.role);
    return (
      <Pressable onPress={() => manage(item)} accessibilityRole="button" accessibilityLabel={`Manage ${memberName(item)}`}>
        <Box flexDirection="row" alignItems="center" gap={3} paddingHorizontal={4} paddingVertical={3} borderBottomWidth={1} borderColor="border">
          <CircleAvatar size={44} name={memberName(item)} uri={item.user?.avatarUrl ?? undefined} />
          <Box flex={1} gap={0.5}>
            <Text variant="bodyStrong" numberOfLines={1}>{memberName(item)}</Text>
            {item.user?.headline ? <Text variant="caption" color="textMuted" numberOfLines={1}>{item.user.headline}</Text> : null}
          </Box>
          <Box paddingHorizontal={2} paddingVertical={1} borderRadius="full" style={{ backgroundColor: theme.controlColors[meta.color].soft.bg }}>
            <Text variant="caption" style={{ color: theme.controlColors[meta.color].soft.fg }}>{meta.label}</Text>
          </Box>
          <Icon name="chevronRight" size="sm" color="textSubtle" />
        </Box>
      </Pressable>
    );
  };

  return (
    <Box flex={1} backgroundColor="bg">
      <SafeAreaView style={{ flex: 1 }} edges={['top']}>
        <Box flexDirection="row" alignItems="center" justifyContent="space-between" paddingHorizontal={2} paddingVertical={1} borderBottomWidth={1} borderColor="border">
          <IconButton name="chevronLeft" accessibilityLabel="Back" variant="ghost" color="neutral" size={2} onPress={() => router.back()} />
          <Text variant="title">Roles &amp; members</Text>
          <IconButton name="plus" accessibilityLabel="Invite members" variant="ghost" color="accent" size={2} onPress={() => router.push({ pathname: '/community/invite', params: { id: communityId } })} />
        </Box>

        <FlatList removeClippedSubviews={false}
          data={members}
          keyExtractor={(m) => m.user?.id ?? String(m.joinedAt)}
          renderItem={renderRow}
          contentContainerStyle={members.length === 0 ? { flexGrow: 1 } : undefined}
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
                <Text variant="body" color="textMuted">No members yet.</Text>
              </Box>
            )
          }
        />
      </SafeAreaView>
    </Box>
  );
}
