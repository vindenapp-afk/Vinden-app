import { useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Flex, Heading, IconButton, Text, Button } from '@radix-ui/themes'
import { Cross2Icon } from '@radix-ui/react-icons'
import PhoneShell from '../../components/PhoneShell.jsx'
import EventCard from '../../components/EventCard.jsx'
import Chip from '../../components/Chip.jsx'
import QueryBoundary from '../../components/QueryBoundary.jsx'
import { useEventList } from '../../services/events.hooks.js'
import { EVENT_CHIPS, EVENT_CHIP_LABELS } from '../../services/events.js'

function ViewAllList({ section, chip }) {
  const navigate = useNavigate()
  const { data, hasNextPage, fetchNextPage, isFetchingNextPage } = useEventList({ scope: 'discover', chip })
  const events = useMemo(
    () => data.events.filter((e) => (section === 'community' ? e.section === 'community' : e.section === 'hatch')),
    [data.events, section],
  )

  if (events.length === 0) {
    return (
      <Flex direction="column" align="center" py="9" px="5" gap="2">
        <Text size="2" color="gray" align="center">No events here yet.</Text>
      </Flex>
    )
  }

  return (
    <Flex direction="column" gap="4" px="5" pb="6">
      {events.map((e) => (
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

export default function EventsViewAllScreen() {
  const navigate = useNavigate()
  const { section } = useParams()
  const [chip, setChip] = useState('all')
  const isCommunity = section === 'community'
  const title = isCommunity ? 'Community Events' : 'Vinden Events'

  return (
    <PhoneShell>
      <Flex direction="column" pt="1" gap="4">
        <Flex align="center" justify="between" px="5">
          <IconButton variant="ghost" color="gray" onClick={() => navigate(-1)} aria-label="Close">
            <Cross2Icon width="18" height="18" />
          </IconButton>
          <Heading as="h2" size="4">{title}</Heading>
          <div style={{ width: 32 }} />
        </Flex>

        <Flex gap="2" px="5" style={{ overflowX: 'auto' }} className="no-scrollbar">
          {EVENT_CHIPS.map((c) => (
            <Chip key={c} label={EVENT_CHIP_LABELS[c]} selected={chip === c} onClick={() => setChip(c)} />
          ))}
        </Flex>

        <QueryBoundary key={`${section}-${chip}`}>
          <ViewAllList section={section} chip={chip} />
        </QueryBoundary>
      </Flex>
    </PhoneShell>
  )
}
