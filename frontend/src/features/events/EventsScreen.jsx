import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Flex, Text, Heading, Button, VisuallyHidden } from '@radix-ui/themes'
import { PlusIcon } from '@radix-ui/react-icons'
import PhoneShell from '../../components/PhoneShell.jsx'
import BottomNav from '../../components/BottomNav.jsx'
import EventCard from '../../components/EventCard.jsx'
import Chip from '../../components/Chip.jsx'
import QueryBoundary from '../../components/QueryBoundary.jsx'
import { useEventList } from '../../services/events.hooks.js'
import { EVENT_CHIPS, EVENT_CHIP_LABELS } from '../../services/events.js'
import emptyEvents from '../../assets/illustrations/empty-events.png'

function EventList({ scope, chip }) {
  const navigate = useNavigate()
  const { data, hasNextPage, fetchNextPage, isFetchingNextPage } = useEventList({ scope, chip })

  if (data.events.length === 0) {
    return (
      <Flex direction="column" align="center" justify="center" gap="3" py="9" px="5">
        <img src={emptyEvents} width="240" height="200" alt="" style={{ objectFit: 'contain', maxWidth: '100%' }} />
        <Text size="3" weight="bold" align="center">
          {scope === 'mine' ? 'Nothing here yet' : 'No events to show'}
        </Text>
        <Text size="2" color="gray" align="center">
          {scope === 'mine'
            ? 'Events you RSVP to or host will appear here.'
            : 'Check back soon, or host the first one.'}
        </Text>
        {data.recommendations.length > 0 && (
          <Flex direction="column" gap="3" mt="4" style={{ width: '100%' }}>
            <Heading as="h2" size="3">Recommended</Heading>
            {data.recommendations.slice(0, 3).map((e) => (
              <EventCard key={e.id} event={e} variant="full" onOpen={() => navigate(`/events/${e.id}`)} />
            ))}
          </Flex>
        )}
      </Flex>
    )
  }

  return (
    <Flex direction="column" gap="4" px="4" pb="6">
      {scope === 'discover' ? ['hatch', 'community'].map((section) => {
        const events = data.events.filter((event) => event.section === section)
        if (!events.length) return null
        return <section key={section} aria-label={section === 'hatch' ? 'Vinden Events' : 'Community Events'}>
          <Flex align="center" justify="between" mb="3">
            <Heading as="h2" size="3">{section === 'hatch' ? 'Vinden Events' : 'Community Events'}</Heading>
            <Button variant="ghost" size="2" onClick={() => navigate(`/events/all/${section}`)}>View All</Button>
          </Flex>
          <Flex gap="3" style={{ overflowX: 'auto', paddingBottom: 8 }}>
            {events.map((event) => <EventCard key={event.id} event={event} onOpen={() => navigate(`/events/${event.id}`)} />)}
          </Flex>
        </section>
      }) : data.events.map((e) => (
        <EventCard key={e.id} event={e} variant="full" onOpen={() => navigate(`/events/${e.id}`)} />
      ))}
      {hasNextPage && (
        <Flex justify="center" pt="2">
          <Button size="2" variant="soft" disabled={isFetchingNextPage} onClick={() => fetchNextPage()}>
            {isFetchingNextPage ? 'Loading…' : 'Load more'}
          </Button>
        </Flex>
      )}
    </Flex>
  )
}

export default function EventsScreen() {
  const navigate = useNavigate()
  const [tab, setTab] = useState('discover') // discover | mine
  const [chip, setChip] = useState('all')
  const scope = tab === 'discover' ? 'discover' : 'mine'

  return (
    <PhoneShell footer={<BottomNav />}>
      <Flex direction="column" pt="1" gap="4">
        <VisuallyHidden><h1>Events</h1></VisuallyHidden>
        <Flex align="center" justify="between" px="4">
          <Flex align="center" gap="5">
            {[
              ['discover', 'Discover'],
              ['mine', 'My Events'],
            ].map(([key, label]) => (
              <button
                key={key}
                type="button"
                aria-pressed={tab === key}
                className="tap-target"
                onClick={() => setTab(key)}
                style={{ background: 'transparent', border: 0, padding: '8px 0', cursor: 'pointer', borderBottom: tab === key ? '2px solid var(--accent-9)' : '2px solid transparent' }}
              >
                <Text size="4" weight="bold" style={{ color: tab === key ? 'var(--accent-9)' : 'var(--gray-11)' }}>
                  {label}
                </Text>
              </button>
            ))}
          </Flex>
          <Button size="2" onClick={() => navigate('/host-event')}>
            <PlusIcon /> Host
          </Button>
        </Flex>

        <Flex gap="2" px="4" style={{ overflowX: 'auto' }} className="no-scrollbar">
          {EVENT_CHIPS.map((c) => (
            <Chip key={c} label={EVENT_CHIP_LABELS[c]} selected={chip === c} onClick={() => setChip(c)} />
          ))}
        </Flex>

        <QueryBoundary key={`${scope}-${chip}`}>
          <EventList scope={scope} chip={chip} />
        </QueryBoundary>
      </Flex>
    </PhoneShell>
  )
}
