import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Flex, Text, Heading, Box, IconButton, Button, Badge, DropdownMenu } from '@radix-ui/themes'
import { ArrowLeftIcon, CalendarIcon, PersonIcon, BookmarkIcon, BookmarkFilledIcon, DotsHorizontalIcon, DownloadIcon } from '@radix-ui/react-icons'
import { MapPin, Flag } from 'lucide-react'
import PhoneShell from '../../components/PhoneShell.jsx'
import Chip from '../../components/Chip.jsx'
import ReasonSheet from '../../components/ReasonSheet.jsx'
import QueryBoundary from '../../components/QueryBoundary.jsx'
import { useApi } from '../../state/ApiProvider.jsx'
import { useEvent, useEventActions } from '../../services/events.hooks.js'
import { calendarIcs } from '../../services/events.js'

const REPORT_REASONS = [
  'Spam or misleading',
  'Inappropriate content',
  'Scam or fraud',
  'Wrong or harmful information',
  'Other',
]

function downloadIcs(text, title) {
  try {
    const blob = new Blob([text], { type: 'text/calendar;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${(title || 'event').replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.ics`
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  } catch {
    /* best-effort; some embedded contexts block downloads */
  }
}

function EventView({ id }) {
  const navigate = useNavigate()
  const client = useApi()
  const { data: event } = useEvent(id)
  const { rsvp, withdraw, toggleSave, report } = useEventActions(id)
  const [reportOpen, setReportOpen] = useState(false)
  const [reportedNote, setReportedNote] = useState(false)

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

  const addToCalendar = async () => {
    try {
      const ics = await calendarIcs(client, id)
      downloadIcs(ics, event.title)
    } catch {
      /* ignore */
    }
  }

  const submitReport = (reason) => {
    report.mutate(
      { reason },
      {
        onSuccess: () => {
          setReportOpen(false)
          setReportedNote(true)
          setTimeout(() => setReportedNote(false), 3000)
        },
      },
    )
  }

  return (
    <>
      <Flex direction="column" pb="6">
        <Box style={{ position: 'relative', background: event.posterUrl ? `linear-gradient(0deg, rgba(0,0,0,.6), rgba(0,0,0,.15)), center / cover url(${JSON.stringify(event.posterUrl)})` : event.poster, padding: '16px 20px 20px', flexShrink: 0 }}>
          <Flex align="center" justify="between">
            <IconButton variant="ghost" onClick={() => navigate(-1)} aria-label="Back">
              <ArrowLeftIcon width="20" height="20" style={{ color: 'white' }} />
            </IconButton>
            <Flex align="center" gap="1">
              <IconButton variant="ghost" aria-label={event.isSaved ? 'Unsave' : 'Save'} disabled={toggleSave.isPending} onClick={() => toggleSave.mutate()}>
                {event.isSaved
                  ? <BookmarkFilledIcon width="18" height="18" style={{ color: 'white' }} />
                  : <BookmarkIcon width="18" height="18" style={{ color: 'white' }} />}
              </IconButton>
              <DropdownMenu.Root>
                <DropdownMenu.Trigger>
                  <IconButton variant="ghost" aria-label="More">
                    <DotsHorizontalIcon width="18" height="18" style={{ color: 'white' }} />
                  </IconButton>
                </DropdownMenu.Trigger>
                <DropdownMenu.Content align="end">
                  <DropdownMenu.Item onClick={addToCalendar}>
                    <DownloadIcon /> Add to calendar
                  </DropdownMenu.Item>
                  {event.canEdit && (
                    <DropdownMenu.Item onClick={() => navigate(`/host-event?edit=${id}`)}>
                      Edit event
                    </DropdownMenu.Item>
                  )}
                  <DropdownMenu.Separator />
                  <DropdownMenu.Item color="red" onClick={() => setReportOpen(true)}>
                    <Flag size={14} /> Report
                  </DropdownMenu.Item>
                </DropdownMenu.Content>
              </DropdownMenu.Root>
            </Flex>
          </Flex>
          <Flex direction="column" mt="5" gap="1">
            <Flex align="center" gap="2">
              <Text size="5" weight="bold" style={{ color: 'white', lineHeight: 1.3 }}>{event.title}</Text>
              {cancelled && <Badge color="red" radius="full">Cancelled</Badge>}
              {event.status === 'live' && <Badge color="green" radius="full">Live</Badge>}
            </Flex>
            <Text size="2" style={{ color: 'rgba(255,255,255,0.8)' }}>
              {event.posterDateBadge} · {event.posterTimeBadge}
            </Text>
          </Flex>
        </Box>

        <Flex direction="column" px="5" pt="4" gap="4">
          {reportedNote && (
            <Box style={{ background: 'var(--green-3)', border: '1px solid var(--green-6)', borderRadius: 'var(--radius-3)', padding: 10 }}>
              <Text size="2" color="green">Thanks — our team will review this event.</Text>
            </Box>
          )}

          <Flex direction="column" gap="2">
            <Flex align="center" gap="2">
              <CalendarIcon style={{ color: 'var(--gray-9)' }} />
              <Text size="2" color="gray">{event.fullDateTime}{event.durationLabel ? ` · ${event.durationLabel}` : ''}</Text>
            </Flex>
            <Flex align="center" gap="2">
              <MapPin size={15} color="var(--gray-9)" />
              <Text size="2" color="gray">{event.venue}</Text>
            </Flex>
          </Flex>

          <Flex align="center" gap="3">
            <Flex align="center">
              {['#6366F1', '#EC4899', '#22C55E'].slice(0, Math.min(3, event.attendeeCount ?? 0)).map((c, i) => (
                <Flex key={i} align="center" justify="center" style={{ width: 26, height: 26, borderRadius: '50%', background: c, border: '2px solid var(--color-surface)', marginLeft: i === 0 ? 0 : -8 }}>
                  <PersonIcon width="12" height="12" style={{ color: 'white' }} />
                </Flex>
              ))}
            </Flex>
            <Text size="2" weight="medium">
              {event.capacity != null ? `${event.attendeeCount}/${event.capacity}` : `${event.attendeeCount} going`}
            </Text>
            <Text size="1" color={event.isFull ? 'red' : 'gray'}>{event.seatsLabel}</Text>
          </Flex>

          <Text size="2" color="gray">
            Hosted by <Text weight="medium">{event.hostName}</Text>
            {event.communityName && <> in <Text weight="medium" className="tap-target" style={{ color: 'var(--accent-11)' }} onClick={() => event.communityId && navigate(`/community/${event.communityId}`)}>{event.communityName}</Text></>}
          </Text>

          {event.description && (
            <Box>
              <Heading as="h2" size="3" mb="2">About</Heading>
              <Text size="2" color="gray" style={{ whiteSpace: 'pre-wrap' }}>{event.description}</Text>
            </Box>
          )}

          {(event.category || event.eventType || event.isFree != null) && (
            <Flex direction="column" gap="3">
              {event.eventType && (
                <Flex align="center" justify="between"><Text size="2" color="gray">Type</Text><Text size="2" weight="medium" style={{ textTransform: 'capitalize' }}>{event.eventType.replace('_', ' ')}</Text></Flex>
              )}
              {event.category && (
                <Flex align="center" justify="between"><Text size="2" color="gray">Category</Text><Text size="2" weight="medium" style={{ textTransform: 'capitalize' }}>{event.category}</Text></Flex>
              )}
              <Flex align="center" justify="between"><Text size="2" color="gray">Price</Text><Text size="2" weight="medium">{event.isFree ? 'Free' : 'Paid'}</Text></Flex>
            </Flex>
          )}

          {event.speakers.length > 0 && (
            <Box>
              <Heading as="h2" size="3" mb="2">Speakers</Heading>
              <Flex direction="column" gap="3">
                {event.speakers.map((s, i) => (
                  <Flex key={i} align="center" gap="2">
                    <Box style={{ width: 36, height: 36, borderRadius: '50%', background: 'var(--gray-5)', flexShrink: 0 }} />
                    <Flex direction="column">
                      <Text size="2" weight="bold">{s.name}</Text>
                      {s.role && <Text size="1" color="gray">{s.role}</Text>}
                    </Flex>
                  </Flex>
                ))}
              </Flex>
            </Box>
          )}

          {event.tags.length > 0 && (
            <Flex gap="2" wrap="wrap">
              {event.tags.map((t) => <Chip key={t} label={t} selected={false} />)}
            </Flex>
          )}

          {event.guidelines.length > 0 && (
            <Box>
              <Heading as="h2" size="3" mb="2">Event Guidelines</Heading>
              <Flex direction="column" gap="2" mt="1">
                {event.guidelines.map((g, i) => (
                  <Flex key={i} gap="2" align="start">
                    <Text size="2" color="gray">•</Text>
                    <Text size="2" color="gray">{g}</Text>
                  </Flex>
                ))}
              </Flex>
            </Box>
          )}

          <Flex direction="column" align="center" gap="2" mt="2">
            <Button
              size="3"
              style={{ width: '100%' }}
              variant={attending ? 'soft' : 'solid'}
              color={attending ? 'red' : undefined}
              disabled={rsvpDisabled}
              onClick={() => (attending ? withdraw.mutate() : rsvp.mutate())}
            >
              {rsvpLabel}
            </Button>
            {attending && <Text size="1" color="gray">You&apos;re attending this event.</Text>}
          </Flex>
        </Flex>
      </Flex>

      <ReasonSheet
        open={reportOpen}
        onClose={() => setReportOpen(false)}
        title="Report Event"
        placeholder="Select a reason"
        reasons={REPORT_REASONS}
        submitLabel="Report"
        color="red"
        onSubmit={submitReport}
      />
    </>
  )
}

export default function EventDetailScreen() {
  const { id } = useParams()
  const navigate = useNavigate()
  return (
    <PhoneShell>
      <QueryBoundary
        key={id}
        fallback={(err, retry) => (
          <Flex direction="column" align="center" justify="center" style={{ flex: 1 }} gap="3">
            <Text color="gray">{err?.message || 'Event not found.'}</Text>
            <Button onClick={() => navigate('/events')}>Back to Events</Button>
            <Button variant="soft" onClick={retry}>Retry</Button>
          </Flex>
        )}
      >
        <EventView id={id} />
      </QueryBoundary>
    </PhoneShell>
  )
}
