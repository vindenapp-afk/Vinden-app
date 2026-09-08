/**
 * CommunityCard — a joinable community (Figma 6838:14677).
 * Cover + logo + name + description + member/post stats + category tags + member avatars +
 * Join button. Composed from DS atoms. Cover/logo/member images are placeholders (no bundled
 * asset pack) — flagged. Card radius 24 and grass-green have no exact DS token (radius max 16,
 * accent is blue) → approximated (raw radius, `success` green for Join).
 */
import React from 'react';
import { Box, Text, Button, Avatar, Tag, Icon } from '@hatch/ui';

export type Community = {
  id: string;
  name: string;
  emoji: string;
  description: string;
  members: string;
  posts: string;
  tags: string[];
  joinText: string;
};

export function CommunityCard({
  community,
  joined,
  onToggle,
}: {
  community: Community;
  joined: boolean;
  onToggle: () => void;
}) {
  return (
    <Box
      borderWidth={1}
      borderColor="border"
      backgroundColor="surface"
      overflow="hidden"
      style={{ borderRadius: 24 }}
    >
      {/* Cover (placeholder) */}
      <Box height={100} backgroundColor="surfaceActive" />

      <Box padding={4} gap={6}>
        <Box gap={4}>
          {/* Profile */}
          <Box gap={2}>
            <Box
              width={64}
              height={64}
              borderRadius="full"
              backgroundColor="accentSubtle"
              alignItems="center"
              justifyContent="center"
            >
              <Text style={{ fontSize: 30 }}>{community.emoji}</Text>
            </Box>
            <Box gap={1}>
              <Text variant="title">{community.name}</Text>
              <Text variant="caption" color="textMuted" numberOfLines={2}>
                {community.description}
              </Text>
            </Box>
          </Box>

          {/* Stats */}
          <Box gap={3}>
            <Box flexDirection="row" gap={4}>
              <Box flexDirection="row" alignItems="center" gap={1}>
                <Icon name="user" size="sm" color="textMuted" />
                <Text variant="label" color="textMuted">
                  {community.members}
                </Text>
              </Box>
              <Box flexDirection="row" alignItems="center" gap={1}>
                <Icon name="comment" size="sm" color="textMuted" />
                <Text variant="label" color="textMuted">
                  {community.posts}
                </Text>
              </Box>
            </Box>
            <Box flexDirection="row" flexWrap="wrap" gap={2}>
              {community.tags.map((t) => (
                <Tag key={t} size="sm">
                  {t}
                </Tag>
              ))}
            </Box>
          </Box>

          {/* Member avatars + text */}
          <Box flexDirection="row" alignItems="center" gap={2}>
            <Box flexDirection="row">
              {['A', 'B', 'C'].map((n, i) => (
                <Box key={n} style={{ marginLeft: i === 0 ? 0 : -8 }}>
                  <Avatar name={n} size="sm" />
                </Box>
              ))}
            </Box>
            <Text variant="caption" color="text">
              {community.joinText}
            </Text>
          </Box>
        </Box>

        {/* Join */}
        <Button
          variant={joined ? 'soft' : 'solid'}
          color={joined ? 'neutral' : 'success'}
          size={3}
          onPress={onToggle}
        >
          {joined ? 'Joined' : 'Join Community'}
        </Button>
      </Box>
    </Box>
  );
}

export default CommunityCard;
