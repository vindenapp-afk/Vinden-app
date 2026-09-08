import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Flex, Text, Heading, Box, IconButton, Button, Badge } from '@radix-ui/themes'
import { ArrowLeftIcon, CalendarIcon, PersonIcon, Share1Icon } from '@radix-ui/react-icons'
import { MapPin } from 'lucide-react'
import PhoneShell from '../../components/PhoneShell.jsx'
import { getEventById, EVENT_GUIDELINES_INTRO, EVENT_GUIDELINES } from '../../data/eventsData.js'

export default function EventDetailScreen() {
  const navigate = useNavigate()
  const { id } = useParams()
  const event = getEventById(id)
  const [attending, setAttending] = useState(event?.isAttending ?? false)

  if (!event) {
    return (
      <PhoneShell>
        <Flex direction="column" align="center" justify="center" style={{ flex: 1 }} gap="3">
          <Text color="gray">Event not found.</Text>
          <Button onClick={() => navigate('/events')}>Back to Events</Button>
        </Flex>
      </PhoneShell>
    )
  }

  return (
    <PhoneShell>
      <Flex direction="column" pb="6">
        <Box style={{ position: 'relative', background: event.poster, padding: '16px 20px 20px', flexShrink: 0 }}>
          <Flex align="center" justify="between">
            <IconButton variant="ghost" onClick={() => navigate(-1)} aria-label="Back">
              <ArrowLeftIcon width="20" height="20" style={{ color: 'white' }} />
            </IconButton>
            <IconButton variant="ghost" aria-label="Share">
              <Share1Icon width="18" height="18" style={{ color: 'white' }} />
            </IconButton>
          </Flex>
          <Flex direction="column" mt="5" gap="1">
            <Text size="5" weight="bold" style={{ color: 'white', lineHeight: 1.3 }}>
              {event.title}
            </Text>
            <Text size="2" style={{ color: 'rgba(255,255,255,0.8)' }}>
              {event.posterDateBadge} · {event.posterTimeBadge}
            </Text>
          </Flex>
        </Box>

        <Flex direction="column" px="5" pt="4" gap="4">
          <Flex direction="column" gap="2">
            <Flex align="center" gap="2">
              <CalendarIcon style={{ color: 'var(--gray-9)' }} />
              <Text size="2" color="gray">
                {event.fullDateTime}
              </Text>
            </Flex>
            <Flex align="center" gap="2">
              <MapPin size={15} color="var(--gray-9)" />
              <Text size="2" color="gray">
                {event.location}
              </Text>
            </Flex>
          </Flex>

          <Flex align="center" gap="3">
            <Flex align="center">
              {['#6366F1', '#EC4899', '#22C55E'].map((c, i) => (
                <Flex
                  key={i}
                  align="center"
                  justify="center"
                  style={{
                    width: 26,
                    height: 26,
                    borderRadius: '50%',
                    background: c,
                    border: '2px solid var(--color-surface)',
                    marginLeft: i === 0 ? 0 : -8,
                  }}
                >
                  <PersonIcon width="12" height="12" style={{ color: 'white' }} />
                </Flex>
              ))}
            </Flex>
            <Text size="2" weight="medium">
              {event.attendance.going}/{event.attendance.capacity}
            </Text>
            <Text size="1" color="gray">
              {event.attendance.seatsLeftLabel}
            </Text>
          </Flex>

          <Text size="2" color="gray">
            Post by <Text weight="medium">{event.postedBy.name}</Text> posted on @{event.postedBy.community}
          </Text>

          <Box>
            <Heading size="3" mb="2">
              About
            </Heading>
            <Text size="2" color="gray">
              {event.about}
            </Text>
          </Box>

          <Flex direction="column" gap="3">
            {event.details.map((d) => (
              <Flex key={d.label} align="center" justify="between">
                <Text size="2" color="gray">
                  {d.label}
                </Text>
                <Text size="2" weight="medium">
                  {d.value}
                </Text>
              </Flex>
            ))}
          </Flex>

          <Box>
            <Heading size="3" mb="2">
              Guest
            </Heading>
            <Flex align="center" justify="between">
              <Flex align="center" gap="2">
                <Box style={{ width: 36, height: 36, borderRadius: '50%', background: event.host.avatarColor, flexShrink: 0 }} />
                <Flex direction="column">
                  <Text size="2" weight="bold">
                    {event.guestSpeaker.name}
                  </Text>
                  <Text size="1" color="gray">
                    {event.guestSpeaker.role}
                  </Text>
                </Flex>
              </Flex>
              <Badge color="indigo" variant="soft" radius="full">
                {event.guestSpeaker.tag}
              </Badge>
            </Flex>
          </Box>

          <Box>
            <Heading size="3" mb="2">
              Event Guidelines
            </Heading>
            <Text size="2" color="gray">
              {EVENT_GUIDELINES_INTRO}
            </Text>
            <Flex direction="column" gap="2" mt="3">
              {EVENT_GUIDELINES.map((g) => (
                <Flex key={g} gap="2" align="start">
                  <Text size="2" color="gray">
                    •
                  </Text>
                  <Text size="2" color="gray">
                    {g}
                  </Text>
                </Flex>
              ))}
            </Flex>
          </Box>

          <Flex direction="column" align="center" gap="2" mt="2">
            <Button
              size="3"
              style={{ width: '100%' }}
              variant={attending ? 'soft' : 'solid'}
              color={attending ? 'red' : undefined}
              onClick={() => setAttending((a) => !a)}
            >
              {attending ? 'Withdraw' : 'RSVP to Event'}
            </Button>
            {attending && (
              <Text size="1" color="gray">
                You&apos;re attending this event.
              </Text>
            )}
          </Flex>
        </Flex>
      </Flex>
    </PhoneShell>
  )
}
