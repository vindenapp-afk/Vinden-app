import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Flex, Heading, IconButton } from '@radix-ui/themes'
import { Cross2Icon, MagnifyingGlassIcon } from '@radix-ui/react-icons'
import PhoneShell from '../../components/PhoneShell.jsx'
import EventCard from '../../components/EventCard.jsx'
import Chip from '../../components/Chip.jsx'
import { EVENT_FILTERS, HATCH_EVENTS, COMMUNITY_EVENTS } from '../../data/eventsData.js'

export default function EventsViewAllScreen() {
  const navigate = useNavigate()
  const { section } = useParams()
  const [filter, setFilter] = useState('All')

  const isHatch = section !== 'community'
  const events = isHatch ? HATCH_EVENTS : COMMUNITY_EVENTS
  const title = isHatch ? 'Hatch Events' : 'Community Events'

  return (
    <PhoneShell>
      <Flex direction="column" pt="1" gap="4">
        <Flex align="center" justify="between" px="5">
          <IconButton variant="ghost" color="gray" onClick={() => navigate(-1)} aria-label="Close">
            <Cross2Icon width="18" height="18" />
          </IconButton>
          <Heading size="4">{title}</Heading>
          <IconButton variant="ghost" color="gray" aria-label="Search">
            <MagnifyingGlassIcon width="18" height="18" />
          </IconButton>
        </Flex>

        <Flex gap="2" px="5" style={{ overflowX: 'auto' }} className="no-scrollbar">
          {EVENT_FILTERS.map((f) => (
            <Chip key={f} label={f} selected={filter === f} onClick={() => setFilter(f)} />
          ))}
        </Flex>

        <Flex direction="column" gap="4" px="5" pb="6">
          {events.map((event) => (
            <EventCard key={event.id} event={event} variant="full" onOpen={() => navigate(`/events/${event.id}`)} />
          ))}
        </Flex>
      </Flex>
    </PhoneShell>
  )
}
