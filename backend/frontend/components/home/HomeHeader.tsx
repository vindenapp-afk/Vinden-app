/**
 * HomeHeader — the feed top bar (Figma 3901:3063): avatar (28px + online dot) + greeting +
 * search / notifications / messages icons. Tapping the avatar opens Profile. DS-composed;
 * avatar image is a placeholder.
 */
import React from 'react';
import { Pressable } from 'react-native';
import { Box, Text, Icon } from '@hatch/ui';
import { CircleAvatar } from '@/components/home/CircleAvatar';

export type HomeHeaderProps = {
  name?: string;
  avatarUri?: string;
  /** Unread conversations — badges the messages icon. */
  unreadMessages?: number;
  onAvatarPress?: () => void;
  onSearch?: () => void;
  onNotifications?: () => void;
  onMessages?: () => void;
};

/** Small count bubble pinned to an icon's top-right. */
function Badge({ count }: { count: number }) {
  return (
    <Box
      position="absolute"
      minWidth={16}
      height={16}
      borderRadius="full"
      backgroundColor="accent"
      alignItems="center"
      justifyContent="center"
      paddingHorizontal={1}
      style={{ top: -4, right: -6 }}
    >
      <Text variant="caption" color="onAccent" style={{ fontSize: 9, lineHeight: 12 }}>
        {count > 9 ? '9+' : count}
      </Text>
    </Box>
  );
}

export function HomeHeader({
  name = 'there',
  avatarUri,
  unreadMessages = 0,
  onAvatarPress,
  onSearch,
  onNotifications,
  onMessages,
}: HomeHeaderProps) {
  return (
    <Box
      flexDirection="row"
      alignItems="center"
      justifyContent="space-between"
      paddingHorizontal={4}
      paddingVertical={2}
      backgroundColor="bg"
    >
      <Box flexDirection="row" alignItems="center" gap={3}>
        <Pressable
          onPress={onAvatarPress}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="Open profile"
        >
          <CircleAvatar size={28} name={name} uri={avatarUri} online />
        </Pressable>
        <Text variant="title">Hi, {name}</Text>
      </Box>

      <Box flexDirection="row" alignItems="center" gap={3}>
        <Pressable
          onPress={onSearch}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="Search"
        >
          <Icon name="search" size="xl" color="text" />
        </Pressable>
        <Pressable
          onPress={onNotifications}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="Notifications"
        >
          <Icon name="bell" size="xl" color="text" />
        </Pressable>
        <Pressable
          onPress={onMessages}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={unreadMessages > 0 ? `Messages, ${unreadMessages} unread` : 'Messages'}
        >
          <Box>
            <Icon name="mail" size="xl" color="text" />
            {unreadMessages > 0 ? <Badge count={unreadMessages} /> : null}
          </Box>
        </Pressable>
      </Box>
    </Box>
  );
}

export default HomeHeader;
