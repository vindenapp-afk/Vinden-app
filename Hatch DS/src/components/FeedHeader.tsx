/**
 * FeedHeader — top bar of the feed screen.
 * Composed of: Text, Avatar, Button/Icon.
 * Spec: specs/components/feed-header.md
 */
import React from 'react';
import { Pressable } from 'react-native';
import { Box } from '../atoms/Box';
import { Text } from '../atoms/Text';
import { Avatar } from '../atoms/Avatar';
import { IconButton } from '../atoms/IconButton';

export type FeedHeaderProps = {
  title?: string;
  user?: { name: string; avatarUri?: string };
  onCompose?: () => void;
  onProfile?: () => void;
};

export function FeedHeader({ title = 'Hatch', user, onCompose, onProfile }: FeedHeaderProps) {
  return (
    <Box
      flexDirection="row"
      alignItems="center"
      justifyContent="space-between"
      paddingHorizontal={4}
      paddingVertical={3}
      backgroundColor="bg"
      borderBottomWidth={1}
      borderColor="border"
    >
      <Text variant="title" color="accent">{title}</Text>
      <Box flexDirection="row" alignItems="center" gap={4}>
        <IconButton name="plus" accessibilityLabel="Compose post" size={3} onPress={onCompose} />
        <Pressable onPress={onProfile} accessibilityRole="button" accessibilityLabel="Open profile" hitSlop={8}>
          <Avatar uri={user?.avatarUri} name={user?.name} size="sm" />
        </Pressable>
      </Box>
    </Box>
  );
}

export default FeedHeader;
