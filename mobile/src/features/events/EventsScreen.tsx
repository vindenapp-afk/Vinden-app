import { useState } from 'react'
import { Alert, Pressable, ScrollView } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { router } from 'expo-router'
import { Box, Text, Button, Tag, Icon } from '@hatch/ui'
import { QueryBoundary } from '../../components/QueryBoundary'
import { useEventList } from '../../services/events.hooks'
import { EVENT_CHIPS, EVENT_CHIP_LABELS } from '../../services/events'

function EventRow({ event }: { event: any }) {
  return (
    <Pressable onPress={() => router.push(`/events/${event.id}`)}>
      <Box borderRadius={3} overflow="hidden" marginBottom={4}>
        <Box height={90} style={{ backgroundColor: event.posterColor }} alignItems="flex-start" justifyContent="flex-end" padding={3}>
          <Text variant="bodyStrong" style={{ color: 'white' }}>{event.posterDateBadge} · {event.posterTimeBadge}</Text>
        </Box>
        <Box padding={3} gap={1} backgroundColor="surface">
          <Text variant="bodyStrong" numberOfLines={1}>{event.title}</Text>
          <Text variant="caption" color="textMuted">{event.dateLine}</Text>
          <Text variant="caption" color="textMuted">{event.venue} · {event.attendeesLabel}</Text>
        </Box>
      </Box>
    </Pressable>
  )
}

function EventList({ scope, chip }: { scope: string; chip: string }) {
  const { data, hasNextPage, fetchNextPage, isFetchingNextPage } = useEventList({ scope, chip })

  if (data.events.length === 0) {
    return (
      <Box alignItems="center" gap={3} paddingVertical={9} paddingHorizontal={5}>
        <Icon name="calendar" size="lg" color="textSubtle" />
        <Text variant="bodyStrong" style={{ textAlign: 'center' }}>{scope === 'mine' ? 'Nothing here yet' : 'No events to show'}</Text>
        <Text variant="body" color="textMuted" style={{ textAlign: 'center' }}>
          {scope === 'mine' ? 'Events you RSVP to or host will appear here.' : 'Check back soon, or host the first one.'}
        </Text>
      </Box>
    )
  }

  return (
    <Box paddingHorizontal={5} paddingBottom={6}>
      {data.events.map((e: any) => <EventRow key={e.id} event={e} />)}
      {hasNextPage ? (
        <Box alignItems="center" paddingTop={2}>
          <Button size={2} variant="soft" color="neutral" disabled={isFetchingNextPage} onPress={() => fetchNextPage()}>
            {isFetchingNextPage ? 'Loading…' : 'Load more'}
          </Button>
        </Box>
      ) : null}
    </Box>
  )
}

// Port of frontend/src/features/events/EventsScreen.jsx — "Host" navigates to
// a coming-soon TODO for now (HostEventScreen isn't ported this pass).
export default function EventsScreen() {
  const insets = useSafeAreaInsets()
  const [tab, setTab] = useState<'discover' | 'mine'>('discover')
  const [chip, setChip] = useState('all')

  return (
    <Box flex={1} backgroundColor="bg" style={{ paddingTop: insets.top + 8 }}>
      <Box flexDirection="row" alignItems="center" justifyContent="space-between" paddingHorizontal={5} marginBottom={3}>
        <Box flexDirection="row" gap={5}>
          {(['discover', 'mine'] as const).map((t) => (
            <Pressable key={t} onPress={() => setTab(t)}>
              <Box paddingBottom={2} borderBottomWidth={2} style={{ borderColor: tab === t ? '#2977ff' : 'transparent' }}>
                <Text variant="bodyStrong" color={tab === t ? 'accentText' : 'textMuted'}>{t === 'discover' ? 'Discover' : 'My Events'}</Text>
              </Box>
            </Pressable>
          ))}
        </Box>
        <Button size={2} onPress={() => Alert.alert('Coming soon', 'Hosting an event isn\'t built on mobile yet — use the web app for now.')}>
          Host
        </Button>
      </Box>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 20, gap: 8, marginBottom: 12 }}>
        {EVENT_CHIPS.map((c) => (
          <Tag key={c} selected={chip === c} onPress={() => setChip(c)}>{EVENT_CHIP_LABELS[c]}</Tag>
        ))}
      </ScrollView>

      <QueryBoundary key={`${tab}-${chip}`}>
        <EventList scope={tab === 'discover' ? 'discover' : 'mine'} chip={chip} />
      </QueryBoundary>
    </Box>
  )
}
