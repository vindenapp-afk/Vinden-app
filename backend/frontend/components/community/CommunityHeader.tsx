/**
 * CommunityHeader — the header of a community detail screen. Figma "Community Header" (4426:37849).
 * Cover + overlapping icon tile, name + Join/more actions, description, a member stack, and a
 * Feed / Events / About tab row with a search affordance.
 * Themed by the community's DS control colour, which shows through wherever the community has
 * no uploaded cover/icon.
 */
import React from 'react';
import { Image, Pressable } from 'react-native';
import { useTheme } from '@shopify/restyle';
import { Box, Text, Icon, IconButton } from '@hatch/ui';
import type { Theme } from '@hatch/ui';
import type { ComponentProps } from 'react';
import { CircleAvatar } from '@/components/home/CircleAvatar';
import type { Community } from '@/components/community/CommunityCard';

export const COMMUNITY_TABS = ['Feed', 'Events', 'About'] as const;
export type CommunityTab = (typeof COMMUNITY_TABS)[number];

type IconName = ComponentProps<typeof Icon>['name'];
const TAB_ICON: Record<CommunityTab, IconName> = { Feed: 'menu', Events: 'calendar', About: 'user' };

export function CommunityHeader({
  community,
  joined,
  membersLabel = '1.2K Members',
  activeTab,
  onTabChange,
  onJoin,
  onMore,
  onSearch,
  canManage = false,
  onManage,
}: {
  community: Community;
  joined: boolean;
  membersLabel?: string;
  activeTab: CommunityTab;
  onTabChange: (t: CommunityTab) => void;
  onJoin: () => void;
  onMore: () => void;
  onSearch: () => void;
  /** Admins & moderators get a settings entry to the management console (Figma admin/mod gear). */
  canManage?: boolean;
  onManage?: () => void;
}) {
  const theme = useTheme<Theme>();
  const soft = theme.controlColors[community.accent].soft;

  return (
    <Box>
      {/* Cover — the community's cover image, falling back to the accent tint */}
      <Box style={{ height: 96, backgroundColor: soft.bg }}>
        {community.coverUrl ? (
          <Image
            source={{ uri: community.coverUrl }}
            style={{ width: '100%', height: '100%' }}
            resizeMode="cover"
          />
        ) : null}
      </Box>

      <Box paddingHorizontal={4} paddingBottom={4} gap={5}>
        {/* Icon tile overlapping the cover */}
        <Box
          width={64}
          height={64}
          borderRadius="full"
          alignItems="center"
          justifyContent="center"
          borderWidth={2}
          overflow="hidden"
          style={{ marginTop: -32, backgroundColor: soft.bg, borderColor: theme.colors.bg }}
        >
          {community.profileUrl ? (
            <Image
              source={{ uri: community.profileUrl }}
              style={{ width: '100%', height: '100%' }}
              resizeMode="cover"
            />
          ) : (
            <Text variant="title" style={{ color: soft.fg }}>{community.name.charAt(0)}</Text>
          )}
        </Box>

        {/* Name + actions + description */}
        <Box gap={2}>
          <Box flexDirection="row" alignItems="center" justifyContent="space-between">
            <Text variant="title" numberOfLines={1} style={{ flex: 1 }}>{community.name}</Text>
            <Box flexDirection="row" alignItems="center" gap={3}>
              <IconButton
                name={joined ? 'check' : 'plus'}
                accessibilityLabel={joined ? 'Joined' : 'Join community'}
                variant={joined ? 'soft' : 'solid'}
                color={joined ? 'success' : community.accent}
                size={2}
                onPress={onJoin}
              />
              {canManage && onManage ? (
                <IconButton name="settings" accessibilityLabel="Manage community" variant="soft" color="accent" size={2} onPress={onManage} />
              ) : null}
              <IconButton name="more" accessibilityLabel="Community options" variant="soft" color="neutral" size={2} onPress={onMore} />
            </Box>
          </Box>
          <Text variant="body" color="text" style={{ fontSize: 14, lineHeight: 20 }}>{community.description}</Text>
        </Box>

        {/* Members */}
        <Box flexDirection="row" alignItems="center" gap={2}>
          {community.memberNames && community.memberNames.length > 0 ? (
            <Box flexDirection="row" alignItems="center">
              {community.memberNames.slice(0, 3).map((n) => (
                <Box key={n} style={{ marginRight: -4 }} borderWidth={1} borderColor="bg" borderRadius="full">
                  <CircleAvatar size={24} name={n} />
                </Box>
              ))}
            </Box>
          ) : null}
          <Text variant="caption" color="text">{membersLabel}</Text>
        </Box>
      </Box>

      {/* Tabs + search */}
      <Box
        flexDirection="row"
        alignItems="flex-end"
        justifyContent="space-between"
        paddingHorizontal={4}
        borderBottomWidth={1}
        borderColor="border"
      >
        <Box flexDirection="row" alignItems="center" gap={4}>
          {COMMUNITY_TABS.map((t) => {
            const active = t === activeTab;
            return (
              <Pressable key={t} onPress={() => onTabChange(t)} accessibilityRole="tab" accessibilityState={{ selected: active }}>
                <Box
                  flexDirection="row"
                  alignItems="center"
                  gap={1}
                  paddingVertical={3}
                  borderBottomWidth={1}
                  borderColor={active ? 'accent' : 'transparent'}
                >
                  <Icon name={TAB_ICON[t]} size="md" color={active ? 'accent' : 'textMuted'} />
                  <Text variant="label" color={active ? 'accent' : 'textMuted'}>{t}</Text>
                </Box>
              </Pressable>
            );
          })}
        </Box>
        <Pressable onPress={onSearch} hitSlop={8} accessibilityRole="button" accessibilityLabel="Search community" style={{ paddingVertical: 8 }}>
          <Icon name="search" size="xl" color="text" />
        </Pressable>
      </Box>
    </Box>
  );
}

export default CommunityHeader;
