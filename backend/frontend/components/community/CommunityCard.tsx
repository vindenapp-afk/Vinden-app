/**
 * CommunityCard — a community in the Communities list. Figma "Community Card" (6838:14677).
 * Banner + overlapping icon tile, name + description, stats (members · posts), category tags,
 * a member avatar stack + join line, and a themed Join/Joined button.
 *
 * Each community carries an `accent` (a DS control colour) so the card chrome + Join button
 * match the design's per-community colour (green/pink/amber/blue → success/error/warning/accent).
 * The DS has no bespoke "grass" palette, so the green variant uses `success`; banner/icon tiles
 * are colour placeholders (no photo asset pack).
 */
import React, { useState } from 'react';
import { Image, Pressable } from 'react-native';
import { useTheme } from '@shopify/restyle';
import { Box, Text, Button, Icon, Tag } from '@hatch/ui';
import type { Theme } from '@hatch/ui';
import { CircleAvatar } from '@/components/home/CircleAvatar';

/** The DS control colours a community card themes itself with. */
export type CommunityAccent = 'success' | 'error' | 'warning' | 'accent';

export type Community = {
  id: string;
  name: string;
  description: string;
  accent: CommunityAccent;
  members: string; // "268.7K"
  posts?: string; // "16.2K" — absent for real communities (no post-count in the list DTO)
  tags: string[];
  memberNames?: string[]; // avatars in the stack — absent for real communities
  joinLine: string; // "Join Alicia, Marcus and 2K more"
  joined?: boolean;
  /** Resolved icon/cover urls. Absent → the accent-tinted placeholder shows. */
  profileUrl?: string | null;
  coverUrl?: string | null;
};

function Stat({ icon, value }: { icon: 'user' | 'comment'; value: string }) {
  return (
    <Box flexDirection="row" alignItems="center" gap={1.5}>
      <Icon name={icon} size="sm" color="textMuted" />
      <Text variant="label" color="textMuted">{value}</Text>
    </Box>
  );
}

export function CommunityCard({
  community,
  onPress,
  onJoin,
}: {
  community: Community;
  onPress?: () => void;
  onJoin?: (joined: boolean) => void;
}) {
  const theme = useTheme<Theme>();
  const [joined, setJoined] = useState(!!community.joined);
  const soft = theme.controlColors[community.accent].soft;
  const border = theme.controlColors[community.accent].outline.border;

  const toggleJoin = () => {
    setJoined((j) => {
      onJoin?.(!j);
      return !j;
    });
  };

  return (
    <Pressable onPress={onPress} disabled={!onPress} accessibilityRole={onPress ? 'button' : undefined}>
      <Box
        borderWidth={1}
        borderRadius={6}
        overflow="hidden"
        backgroundColor="surface"
        style={{ borderColor: border }}
      >
        {/* Banner — the cover image, falling back to the accent tint */}
        <Box style={{ height: 100, backgroundColor: soft.bg }}>
          {community.coverUrl ? (
            <Image
              source={{ uri: community.coverUrl }}
              style={{ width: '100%', height: '100%' }}
              resizeMode="cover"
            />
          ) : null}
        </Box>

        <Box padding={4} gap={6}>
          <Box gap={4}>
            {/* Profile */}
            <Box gap={2}>
              <Box
                width={64}
                height={64}
                borderRadius="full"
                alignItems="center"
                justifyContent="center"
                borderWidth={2}
                overflow="hidden"
                style={{ marginTop: -48, backgroundColor: soft.bg, borderColor: theme.colors.bg }}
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
              <Box gap={1}>
                <Text variant="title">{community.name}</Text>
                <Text variant="caption" color="textMuted" numberOfLines={3}>{community.description}</Text>
              </Box>
            </Box>

            {/* Stats + tags */}
            <Box gap={3}>
              <Box flexDirection="row" alignItems="center" gap={4}>
                <Stat icon="user" value={community.members} />
                {community.posts ? <Stat icon="comment" value={community.posts} /> : null}
              </Box>
              {community.tags.length > 0 ? (
                <Box flexDirection="row" alignItems="center" gap={2} flexWrap="wrap">
                  {community.tags.map((t) => (
                    <Tag key={t} size="sm">{t}</Tag>
                  ))}
                </Box>
              ) : null}
            </Box>

            {/* Member stack + join line */}
            <Box flexDirection="row" alignItems="center" gap={3}>
              {community.memberNames && community.memberNames.length > 0 ? (
                <Box flexDirection="row" alignItems="center">
                  {community.memberNames.slice(0, 3).map((n) => (
                    <Box key={n} style={{ marginRight: -8 }} borderWidth={2} borderColor="bg" borderRadius="full">
                      <CircleAvatar size={28} name={n} />
                    </Box>
                  ))}
                </Box>
              ) : null}
              <Text variant="caption" color="text" numberOfLines={1} style={{ flex: 1 }}>{community.joinLine}</Text>
            </Box>
          </Box>

          {/* Join button */}
          <Button
            variant={joined ? 'soft' : 'solid'}
            color={community.accent}
            size={3}
            leading={<Icon name={joined ? 'check' : 'plus'} size="sm" tint={joined ? soft.fg : theme.colors.onAccent} />}
            onPress={toggleJoin}
          >
            {joined ? 'Joined' : 'Join Community'}
          </Button>
        </Box>
      </Box>
    </Pressable>
  );
}

export default CommunityCard;
