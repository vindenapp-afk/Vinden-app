/**
 * PersonCard — a person/community search result. Figma "Person" (4596:17781).
 * Avatar (online) + name (+ verified) + headline + location + a members row (overlapping
 * avatars + mutual/connections stat). Reused for both People and Communities results.
 */
import React from 'react';
import { Pressable } from 'react-native';
import { Box, Text, Icon } from '@hatch/ui';
import { CircleAvatar } from '@/components/home/CircleAvatar';

export type SearchPerson = {
  id: string;
  username?: string; // people results only — the handle their profile is keyed by
  name: string;
  avatarUri?: string;
  verified?: boolean;
  headline: string;
  location?: string;
  stackNames: string[]; // avatars in the members stack
  stat: string; // e.g. "3 Mutual · 1.2K Connections" or "1.2K Members"
};

function AvatarStack({ names }: { names: string[] }) {
  return (
    <Box flexDirection="row" alignItems="center">
      {names.slice(0, 3).map((n) => (
        <Box
          key={n}
          style={{ marginRight: -6 }}
          borderWidth={2}
          borderColor="bg"
          borderRadius="full"
        >
          <CircleAvatar size={24} name={n} />
        </Box>
      ))}
    </Box>
  );
}

export function PersonCard({ person, onPress }: { person: SearchPerson; onPress?: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
    >
      <Box
        flexDirection="row"
        gap={3}
        alignItems="flex-start"
        paddingHorizontal={4}
        paddingVertical={4}
      >
        <CircleAvatar size={40} name={person.name} uri={person.avatarUri} online />
        <Box flex={1} gap={2}>
          <Box gap={1}>
            <Box flexDirection="row" alignItems="center" gap={1}>
              <Text variant="title" numberOfLines={1} style={{ flexShrink: 1 }}>
                {person.name}
              </Text>
              {person.verified ? <Icon name="check" size="sm" color="accent" /> : null}
            </Box>
            {person.headline ? (
              <Text variant="body" color="text" numberOfLines={2}>
                {person.headline}
              </Text>
            ) : null}
            {person.location ? (
              <Text variant="label" color="textMuted">
                {person.location}
              </Text>
            ) : null}
          </Box>
          {person.stackNames.length > 0 || person.stat ? (
            <Box flexDirection="row" alignItems="center" gap={2}>
              <AvatarStack names={person.stackNames} />
              <Text variant="caption" color="text">
                {person.stat}
              </Text>
            </Box>
          ) : null}
        </Box>
      </Box>
    </Pressable>
  );
}

export default PersonCard;
