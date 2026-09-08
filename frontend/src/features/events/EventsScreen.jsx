import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Flex, Text, Heading, IconButton, Button } from '@radix-ui/themes'
import { ChevronDownIcon, MagnifyingGlassIcon, MixerHorizontalIcon } from '@radix-ui/react-icons'
import { SearchX } from 'lucide-react'
import PhoneShell from '../../components/PhoneShell.jsx'
import BottomNav from '../../components/BottomNav.jsx'
import EventCard from '../../components/EventCard.jsx'
import Chip from '../../components/Chip.jsx'
import EventFilterSheet from '../../components/EventFilterSheet.jsx'
import { EVENT_FILTERS, HATCH_EVENTS, COMMUNITY_EVENTS, getEventsByCommunityIds } from '../../data/eventsData.js'
import { COMMUNITIES } from '../../data/mockData.js'

export default function EventsScreen() {
  const navigate = useNavigate()
  const [tab, setTab] = useState('discover') // discover | my-events
  const [filter, setFilter] = useState('All')
  const [filterSheetOpen, setFilterSheetOpen] = useState(false)
  const [communityFilters, setCommunityFilters] = useState([])

  const filteredResults = useMemo(() => getEventsByCommunityIds(communityFilters), [communityFilters])
  const filterNames = communityFilters.map((id) => COMMUNITIES.find((c) => c.id === id)?.name).filter(Boolean)

  return (
    <PhoneShell footer={<BottomNav />}>
      <Flex direction="column" pt="1" gap="4">
        <Flex align="center" justify="between" px="5">
          <Flex align="center" gap="5">
            <Flex
              align="center"
              gap="1"
              pb="2"
              className="tap-target"
              onClick={() => setTab('discover')}
              style={{ borderBottom: tab === 'discover' ? '2px solid var(--accent-9)' : '2px solid transparent' }}
            >
              <Text size="4" weight="bold" style={{ color: tab === 'discover' ? 'var(--accent-9)' : 'var(--gray-11)' }}>
                Discover
              </Text>
              <ChevronDownIcon style={{ color: tab === 'discover' ? 'var(--accent-9)' : 'var(--gray-11)' }} />
            </Flex>
            <Flex
              align="center"
              pb="2"
              className="tap-target"
              onClick={() => setTab('my-events')}
              style={{ borderBottom: tab === 'my-events' ? '2px solid var(--accent-9)' : '2px solid transparent' }}
            >
              <Text size="4" weight="bold" style={{ color: tab === 'my-events' ? 'var(--accent-9)' : 'var(--gray-11)' }}>
                My Events
              </Text>
            </Flex>
          </Flex>
          <Flex align="center" gap="1">
            <IconButton variant="ghost" color="gray" aria-label="Search">
              <MagnifyingGlassIcon width="18" height="18" />
            </IconButton>
            <IconButton
              variant={communityFilters.length > 0 ? 'soft' : 'ghost'}
              color={communityFilters.length > 0 ? 'accent' : 'gray'}
              aria-label="Filter"
              onClick={() => setFilterSheetOpen(true)}
            >
              <MixerHorizontalIcon width="18" height="18" />
            </IconButton>
          </Flex>
        </Flex>

        <Flex gap="2" px="5" style={{ overflowX: 'auto' }} className="no-scrollbar">
          {EVENT_FILTERS.map((f) => (
            <Chip key={f} label={f} selected={filter === f} onClick={() => setFilter(f)} />
          ))}
        </Flex>

        {communityFilters.length > 0 && (
          <Flex align="center" gap="2" px="5" wrap="wrap">
            {filterNames.map((name) => (
              <Chip key={name} label={name} selected />
            ))}
            <Text size="1" color="accent" className="tap-target" onClick={() => setCommunityFilters([])}>
              Clear all
            </Text>
          </Flex>
        )}

        {tab === 'discover' ? (
          communityFilters.length > 0 ? (
            <Flex direction="column" gap="3" px="5" pb="6">
              <Heading size="4">Results</Heading>
              {filteredResults.length > 0 ? (
                <Flex direction="column" gap="3">
                  {filteredResults.map((event) => (
                    <EventCard key={event.id} event={event} variant="full" onOpen={() => navigate(`/events/${event.id}`)} />
                  ))}
                </Flex>
              ) : (
                <Flex direction="column" align="center" gap="3" py="6">
                  <SearchX size={36} color="var(--gray-7)" />
                  <Text size="3" weight="bold" align="center">No events found with the current filters</Text>
                  <Text size="2" color="gray" align="center">Try a different community, or clear your filters.</Text>
                  <Button size="2" variant="soft" color="gray" onClick={() => setCommunityFilters([])}>
                    Clear Filters
                  </Button>

                  <Flex direction="column" gap="3" mt="5" style={{ width: '100%' }}>
                    <Heading size="3">Recommended Events</Heading>
                    {HATCH_EVENTS.slice(0, 2).map((event) => (
                      <EventCard key={event.id} event={event} variant="full" onOpen={() => navigate(`/events/${event.id}`)} />
                    ))}
                  </Flex>
                </Flex>
              )}
            </Flex>
          ) : (
            <Flex direction="column" gap="5" pb="6">
              <Flex direction="column" gap="3">
                <Flex align="center" justify="between" px="5">
                  <Heading size="4">Hatch Events</Heading>
                  <Text
                    size="2"
                    weight="medium"
                    color="gray"
                    className="tap-target"
                    onClick={() => navigate('/events/all/hatch')}
                  >
                    View All
                  </Text>
                </Flex>
                <Flex gap="3" px="5" style={{ overflowX: 'auto' }} className="no-scrollbar">
                  {HATCH_EVENTS.map((event) => (
                    <EventCard key={event.id} event={event} variant="compact" onOpen={() => navigate(`/events/${event.id}`)} />
                  ))}
                </Flex>
              </Flex>

              <Flex direction="column" gap="3">
                <Flex align="center" justify="between" px="5">
                  <Heading size="4">Community Events</Heading>
                  <Text
                    size="2"
                    weight="medium"
                    color="gray"
                    className="tap-target"
                    onClick={() => navigate('/events/all/community')}
                  >
                    View All
                  </Text>
                </Flex>
                <Flex gap="3" px="5" style={{ overflowX: 'auto' }} className="no-scrollbar">
                  {COMMUNITY_EVENTS.map((event) => (
                    <EventCard key={event.id} event={event} variant="compact" onOpen={() => navigate(`/events/${event.id}`)} />
                  ))}
                </Flex>
              </Flex>
            </Flex>
          )
        ) : (
          <Flex direction="column" align="center" justify="center" gap="2" py="8" px="5">
            <Text size="2" color="gray" align="center">
              Events you RSVP to will show up here.
            </Text>
          </Flex>
        )}
      </Flex>

      <EventFilterSheet
        open={filterSheetOpen}
        onClose={() => setFilterSheetOpen(false)}
        selected={communityFilters}
        onApply={setCommunityFilters}
      />
    </PhoneShell>
  )
}
