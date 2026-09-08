/**
 * EventCard — an event in the Events tab / Discover list. Figma "Event card" (7675:64776).
 * A square poster (colour placeholder — no poster URL in the DTO — with a save + price/live
 * overlay) over a content block: title (20/28), date · time, an attendee facepile + count,
 * and an RSVP-state action + more. Radius 16.
 *
 * Backend-blocked (flagged): the poster image and attendee avatars aren't in the events DTO —
 * the poster is a colour placeholder and the facepile uses neutral placeholder circles. RSVP /
 * more open the event detail (where attendance is actually managed) rather than toggling inline.
 */
import React from 'react';
import { Pressable } from 'react-native';
import { useTheme } from '@shopify/restyle';
import { Box, Text, Button, Icon, IconButton } from '@hatch/ui';
import type { Theme } from '@hatch/ui';
import type { EventCardVM } from '@/lib/events';

/** "1.2K" past a thousand, else the plain count — matches the Figma "+1.2K" facepile label. */
function formatCount(n: number): string {
  if (n >= 1000) return `${(n / 1000).toFixed(n % 1000 === 0 ? 0 : 1)}K`;
  return String(n);
}

export function EventCard({
  event,
  onPress,
  onSave,
}: {
  event: EventCardVM;
  onPress?: () => void;
  onSave?: () => void;
}) {
  const theme = useTheme<Theme>();
  const soft = theme.controlColors[event.accent].soft;
  const solid = theme.controlColors[event.accent].solid;
  const isLive = event.status === 'live';
  const isPast = event.status === 'past';
  const faces = Math.min(event.attendeeCount, 3);

  return (
    <Pressable onPress={onPress} disabled={!onPress} accessibilityRole={onPress ? 'button' : undefined}>
      <Box borderWidth={1} borderColor="border" borderRadius={6} overflow="hidden" backgroundColor="surface" style={{ opacity: isPast ? 0.72 : 1 }}>
        {/* Poster (square colour placeholder — no poster URL in the DTO) */}
        <Box width="100%" alignItems="center" justifyContent="center" style={{ aspectRatio: 1, backgroundColor: soft.bg }}>
          <Icon name="calendar" size="lg" tint={solid.bg} />

          {/* Save */}
          <Pressable onPress={onSave} hitSlop={8} accessibilityRole="button" accessibilityLabel={event.isSaved ? 'Unsave event' : 'Save event'} style={{ position: 'absolute', top: 12, left: 12 }}>
            <Box width={32} height={32} borderRadius="full" alignItems="center" justifyContent="center" style={{ backgroundColor: theme.colors.panelSolid }}>
              <Icon name="bookmark" size="sm" color={event.isSaved ? 'accent' : 'text'} />
            </Box>
          </Pressable>

          {/* Live / price chip */}
          <Box position="absolute" flexDirection="row" gap={2} style={{ bottom: 12, left: 12 }}>
            {isLive ? (
              <Box borderRadius="full" paddingHorizontal={2} paddingVertical={1} style={{ backgroundColor: theme.colors.danger }}>
                <Text variant="caption" style={{ color: theme.colors.onDanger }}>● LIVE</Text>
              </Box>
            ) : null}
            <Box borderRadius="full" paddingHorizontal={2} paddingVertical={1} style={{ backgroundColor: theme.colors.panelSolid }}>
              <Text variant="caption" color="text">{event.isFree ? 'Free' : 'Paid'}</Text>
            </Box>
          </Box>
        </Box>

        {/* Content */}
        <Box padding={4} gap={3}>
          <Box gap={1}>
            <Text variant="title" numberOfLines={2}>{event.title}</Text>
            <Box flexDirection="row" alignItems="center" gap={1}>
              <Text variant="label" color="text" numberOfLines={1}>{event.dateLabel}</Text>
              <Text variant="label" color="textSubtle">|</Text>
              <Text variant="label" color="text" numberOfLines={1}>{event.timeLabel}</Text>
            </Box>
          </Box>

          <Box flexDirection="row" alignItems="center" gap={6}>
            {/* Attendee facepile + count */}
            <Box flexDirection="row" alignItems="center" gap={2}>
              {faces > 0 ? (
                <Box flexDirection="row" alignItems="center">
                  {Array.from({ length: faces }).map((_, i) => (
                    <Box
                      key={i}
                      width={32}
                      height={32}
                      borderRadius="full"
                      borderWidth={2}
                      borderColor="surface"
                      backgroundColor="surfaceHover"
                      alignItems="center"
                      justifyContent="center"
                      style={{ marginRight: -4 }}
                    >
                      <Icon name="user" size="sm" color="textSubtle" />
                    </Box>
                  ))}
                </Box>
              ) : null}
              <Text variant="label" color="text" numberOfLines={1}>
                {event.attendeeCount > 0 ? `+${formatCount(event.attendeeCount)}` : 'Be the first'}
              </Text>
            </Box>

            {/* Actions */}
            <Box flex={1} flexDirection="row" alignItems="center" gap={3}>
              <Box flex={1}>
                <Button
                  variant={event.isAttending ? 'soft' : 'solid'}
                  color={event.isAttending ? 'success' : 'accent'}
                  size={2}
                  leading={event.isAttending ? <Icon name="check" size="sm" color="success" /> : undefined}
                  onPress={onPress}
                >
                  {event.isAttending ? 'Attending' : 'RSVP'}
                </Button>
              </Box>
              <IconButton name="more" accessibilityLabel="Event options" variant="soft" color="neutral" size={2} onPress={onPress} />
            </Box>
          </Box>
        </Box>
      </Box>
    </Pressable>
  );
}

export default EventCard;
