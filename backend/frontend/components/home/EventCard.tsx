/**
 * EventCard — an event search result. Figma "Event card" (4596:22406).
 * Accent-tinted card: date/time + save, title + organiser, attendee stack + Attend button.
 */
import React from 'react';
import { Pressable } from 'react-native';
import { Box, Text, Button, Icon } from '@hatch/ui';
import { CircleAvatar } from '@/components/home/CircleAvatar';

export type SearchEvent = {
  id: string;
  dateLabel: string;
  title: string;
  org: string;
  attendeeNames: string[];
  attendeeCount: string; // e.g. "1.2K"
};

export function EventCard({
  event,
  onPress,
  onSave,
  onAttend,
}: {
  event: SearchEvent;
  onPress?: () => void;
  onSave?: () => void;
  onAttend?: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
    >
      <Box
        backgroundColor="accentSubtle"
        borderWidth={1}
        borderColor="border"
        borderRadius={6}
        padding={4}
        gap={6}
      >
        <Box gap={2}>
          <Box flexDirection="row" alignItems="center" gap={3}>
            <Text variant="label" style={{ flex: 1 }} numberOfLines={1}>
              {event.dateLabel}
            </Text>
            <Pressable
              onPress={onSave}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel="Save event"
            >
              <Icon name="bookmark" size="md" color="text" />
            </Pressable>
          </Box>
          <Box gap={1}>
            <Text variant="title" numberOfLines={2}>
              {event.title}
            </Text>
            <Text variant="label" color="textMuted" numberOfLines={1}>
              {event.org}
            </Text>
          </Box>
        </Box>
        <Box flexDirection="row" alignItems="center" gap={4}>
          <Box flexDirection="row" alignItems="center" gap={2}>
            <Box flexDirection="row" alignItems="center">
              {event.attendeeNames.slice(0, 3).map((n) => (
                <Box
                  key={n}
                  style={{ marginRight: -6 }}
                  borderWidth={2}
                  borderColor="bg"
                  borderRadius="full"
                >
                  <CircleAvatar size={32} name={n} />
                </Box>
              ))}
            </Box>
            <Text variant="label">+{event.attendeeCount}</Text>
          </Box>
          <Box flex={1}>
            <Button variant="soft" color="accent" size={2} onPress={onAttend}>
              Attend
            </Button>
          </Box>
        </Box>
      </Box>
    </Pressable>
  );
}

export default EventCard;
