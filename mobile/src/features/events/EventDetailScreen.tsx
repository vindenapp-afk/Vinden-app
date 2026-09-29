import { Alert, ScrollView } from 'react-native'
import { router } from 'expo-router'
import { Box, Text, IconButton, Button, Tag, Icon } from '@hatch/ui'
import { QueryBoundary, DefaultErrorState } from '../../components/QueryBoundary'
import { useEvent, useEventActions } from '../../services/events.hooks'

function EventView({ id }: { id: string }) {
  const { data: event } = useEvent(id)
  const { rsvp, withdraw, toggleSave, report } = useEventActions(id)

  const attending = event.isAttending
  const cancelled = event.status === 'cancelled'
  const past = event.status === 'past'
  const rsvpDisabled = rsvp.isPending || withdraw.isPending || cancelled || past || (!attending && event.isFull)

  const rsvpLabel = attending
    ? 'Withdraw'
    : cancelled
      ? 'Event cancelled'
      : past
        ? 'Event ended'
        : event.isFull
          ? 'Event full'
          : 'RSVP to Event'

  const confirmReport = () => {
    Alert.alert('Report Event', 'Report this event for review?', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Report', style: 'destructive', onPress: () => report.mutate({ reason: 'Other' }) },
    ])
  }

  return (
    <ScrollView contentContainerStyle={{ paddingBottom: 32 }}>
      <Box paddingHorizontal={5} paddingTop={4} paddingBottom={5} style={{ backgroundColor: event.posterColor }}>
        <Box flexDirection="row" alignItems="center" justifyContent="space-between">
          <IconButton name="arrowLeft" accessibilityLabel="Back" variant="ghost" color="neutral" onPress={() => router.back()} />
          <Box flexDirection="row" gap={1}>
            <IconButton name="bookmark" accessibilityLabel={event.isSaved ? 'Unsave' : 'Save'} variant="ghost" color="neutral" disabled={toggleSave.isPending} onPress={() => toggleSave.mutate()} />
            <IconButton name="more" accessibilityLabel="More" variant="ghost" color="neutral" onPress={confirmReport} />
          </Box>
        </Box>
        <Box marginTop={5} gap={1}>
          <Box flexDirection="row" alignItems="center" gap={2}>
            <Text variant="heading" style={{ color: 'white' }}>{event.title}</Text>
            {cancelled ? <Tag>Cancelled</Tag> : null}
            {event.status === 'live' ? <Tag>Live</Tag> : null}
          </Box>
          <Text variant="body" style={{ color: 'rgba(255,255,255,0.8)' }}>{event.posterDateBadge} · {event.posterTimeBadge}</Text>
        </Box>
      </Box>

      <Box paddingHorizontal={5} paddingTop={4} gap={4}>
        <Box gap={2}>
          <Box flexDirection="row" alignItems="center" gap={2}>
            <Icon name="calendar" size="sm" color="textMuted" />
            <Text variant="body" color="textMuted">{event.fullDateTime}{event.durationLabel ? ` · ${event.durationLabel}` : ''}</Text>
          </Box>
          <Box flexDirection="row" alignItems="center" gap={2}>
            <Icon name="location" size="sm" color="textMuted" />
            <Text variant="body" color="textMuted">{event.venue}</Text>
          </Box>
        </Box>

        <Box flexDirection="row" alignItems="center" gap={3}>
          <Text variant="bodyStrong">{event.capacity != null ? `${event.attendeeCount}/${event.capacity}` : `${event.attendeeCount} going`}</Text>
          <Text variant="caption" color={event.isFull ? 'dangerText' : 'textMuted'}>{event.seatsLabel}</Text>
        </Box>

        <Text variant="body" color="textMuted">
          Hosted by <Text variant="bodyStrong">{event.hostName}</Text>
          {event.communityName ? <>{' in '}<Text variant="bodyStrong" color="accentText">{event.communityName}</Text></> : null}
        </Text>

        {event.description ? (
          <Box>
            <Text variant="title" style={{ marginBottom: 8 }}>About</Text>
            <Text variant="body" color="textMuted">{event.description}</Text>
          </Box>
        ) : null}

        <Box gap={2}>
          {event.eventType ? (
            <Box flexDirection="row" justifyContent="space-between"><Text variant="body" color="textMuted">Type</Text><Text variant="bodyStrong" style={{ textTransform: 'capitalize' }}>{event.eventType.replace('_', ' ')}</Text></Box>
          ) : null}
          {event.category ? (
            <Box flexDirection="row" justifyContent="space-between"><Text variant="body" color="textMuted">Category</Text><Text variant="bodyStrong" style={{ textTransform: 'capitalize' }}>{event.category}</Text></Box>
          ) : null}
          <Box flexDirection="row" justifyContent="space-between"><Text variant="body" color="textMuted">Price</Text><Text variant="bodyStrong">{event.isFree ? 'Free' : 'Paid'}</Text></Box>
        </Box>

        {event.speakers.length > 0 ? (
          <Box>
            <Text variant="title" style={{ marginBottom: 8 }}>Speakers</Text>
            <Box gap={3}>
              {event.speakers.map((s: any, i: number) => (
                <Box key={i} flexDirection="row" alignItems="center" gap={2}>
                  <Box width={36} height={36} borderRadius="full" backgroundColor="surfaceHover" />
                  <Box>
                    <Text variant="bodyStrong">{s.name}</Text>
                    {s.role ? <Text variant="caption" color="textMuted">{s.role}</Text> : null}
                  </Box>
                </Box>
              ))}
            </Box>
          </Box>
        ) : null}

        {event.tags.length > 0 ? (
          <Box flexDirection="row" flexWrap="wrap" gap={2}>
            {event.tags.map((t: string) => <Tag key={t}>{t}</Tag>)}
          </Box>
        ) : null}

        {event.guidelines.length > 0 ? (
          <Box>
            <Text variant="title" style={{ marginBottom: 8 }}>Event Guidelines</Text>
            <Box gap={2}>
              {event.guidelines.map((g: string, i: number) => (
                <Box key={i} flexDirection="row" gap={2}>
                  <Text variant="body" color="textMuted">•</Text>
                  <Text variant="body" color="textMuted" style={{ flex: 1 }}>{g}</Text>
                </Box>
              ))}
            </Box>
          </Box>
        ) : null}

        <Box alignItems="center" gap={2} marginTop={2}>
          <Button
            size={4}
            variant={attending ? 'soft' : 'solid'}
            color={attending ? 'error' : 'accent'}
            disabled={rsvpDisabled}
            onPress={() => (attending ? withdraw.mutate() : rsvp.mutate())}
          >
            {rsvpLabel}
          </Button>
          {attending ? <Text variant="caption" color="textMuted">You&apos;re attending this event.</Text> : null}
        </Box>
      </Box>
    </ScrollView>
  )
}

// Port of frontend/src/features/events/EventDetailScreen.jsx — drops
// "Add to calendar" (.ics download doesn't map cleanly to RN without a
// file-sharing dependency) and "Edit event" (HostEventScreen isn't ported);
// report uses a plain Alert with a generic reason instead of ReasonSheet.
export default function EventDetailScreen({ id }: { id: string }) {
  return (
    <Box flex={1} backgroundColor="bg">
      <QueryBoundary
        key={id}
        fallback={(err, retry) => (
          <Box flex={1} alignItems="center" justifyContent="center" gap={3}>
            <DefaultErrorState error={err} onRetry={retry} />
          </Box>
        )}
      >
        <EventView id={id} />
      </QueryBoundary>
    </Box>
  )
}
