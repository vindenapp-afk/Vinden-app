import { useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Flex, Text, Box, IconButton, Button, TextField, TextArea, Heading, Select, Callout } from '@radix-ui/themes'
import { Cross2Icon, ExclamationTriangleIcon } from '@radix-ui/react-icons'
import PhoneShell from '../../components/PhoneShell.jsx'
import Chip from '../../components/Chip.jsx'
import { useCreateEvent } from '../../services/events.hooks.js'
import { useJoinedCommunitiesList } from '../../services/communities.hooks.js'
import {
  EVENT_CATEGORIES,
  EVENT_CATEGORY_LABELS,
  EVENT_TYPES,
  EVENT_TYPE_LABELS,
  localTimezone,
} from '../../services/events.js'

// datetime-local value ("YYYY-MM-DDTHH:mm", local) → UTC ISO the API wants.
function toISO(local) {
  if (!local) return null
  const d = new Date(local)
  return Number.isNaN(d.getTime()) ? null : d.toISOString()
}

// A datetime-local default `n` hours from now, floored to the minute.
function plusHours(n) {
  const d = new Date(Date.now() + n * 3600_000)
  d.setSeconds(0, 0)
  const pad = (x) => String(x).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

export default function HostEventScreen() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const preselectedCommunity = searchParams.get('community')
  const create = useCreateEvent()
  const { data: joinedCommunities = [] } = useJoinedCommunitiesList()

  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [startAt, setStartAt] = useState(plusHours(24))
  const [endAt, setEndAt] = useState(plusHours(25))
  const [venue, setVenue] = useState('')
  const [meetingUrl, setMeetingUrl] = useState('')
  const [category, setCategory] = useState('networking')
  const [eventType, setEventType] = useState('workshop')
  const [priceType, setPriceType] = useState('free')
  const [capacity, setCapacity] = useState('')
  const [tags, setTags] = useState('')
  const [communityId, setCommunityId] = useState(preselectedCommunity || 'none')
  const [error, setError] = useState(null)

  const timezone = localTimezone()

  const startISO = toISO(startAt)
  const endISO = toISO(endAt)
  const hasWhere = venue.trim().length > 0 || meetingUrl.trim().length > 0
  const timeOk = startISO && endISO && new Date(endISO) > new Date(startISO) && new Date(startISO) > new Date()
  const canSubmit = title.trim().length > 0 && hasWhere && timeOk && !create.isPending

  const submit = () => {
    if (!canSubmit) {
      setError(
        !title.trim()
          ? 'Give your event a title.'
          : !hasWhere
            ? 'Add a venue or a meeting link.'
            : !timeOk
              ? 'Start must be in the future and end must be after start.'
              : null,
      )
      return
    }
    setError(null)
    const tagList = tags.split(/[\n,]/).map((t) => t.trim()).filter(Boolean).slice(0, 10)
    const body = {
      title: title.trim(),
      startAt: startISO,
      endAt: endISO,
      timezone,
      category,
      eventType,
      priceType,
      status: 'published',
      ...(description.trim() ? { description: description.trim() } : {}),
      ...(venue.trim() ? { venue: venue.trim() } : {}),
      ...(meetingUrl.trim() ? { meetingUrl: meetingUrl.trim() } : {}),
      ...(capacity && Number(capacity) > 0 ? { capacity: Number(capacity) } : {}),
      ...(tagList.length ? { tags: tagList } : {}),
      ...(communityId && communityId !== 'none' ? { communityId } : {}),
    }
    create.mutate(body, {
      onSuccess: (res) => navigate(res?.eventId ? `/events/${res.eventId}` : '/events'),
      onError: (err) => setError(err?.message || 'Could not create the event.'),
    })
  }

  return (
    <PhoneShell>
      <Flex direction="column" style={{ flex: 1 }}>
        <Flex align="center" justify="between" px="4" py="3" flexShrink="0" style={{ borderBottom: '1px solid var(--gray-4)' }}>
          <IconButton variant="ghost" color="gray" onClick={() => navigate(-1)} aria-label="Close">
            <Cross2Icon width="20" height="20" />
          </IconButton>
          <Heading as="h1" size="4">Host Event</Heading>
          <Button size="2" disabled={!canSubmit} onClick={submit}>
            {create.isPending ? 'Creating…' : 'Create'}
          </Button>
        </Flex>

        <Flex direction="column" px="4" pt="4" pb="6" gap="5" style={{ flex: 1, overflowY: 'auto' }}>
          {error && (
            <Callout.Root color="red" size="1">
              <Callout.Icon><ExclamationTriangleIcon /></Callout.Icon>
              <Callout.Text>{error}</Callout.Text>
            </Callout.Root>
          )}

          <Box>
            <Text size="2" weight="bold" style={{ display: 'block', marginBottom: 8 }}>Title</Text>
            <TextField.Root size="3" placeholder="e.g. Intro to System Design" value={title} onChange={(e) => setTitle(e.target.value)} aria-label="Event title" />
          </Box>

          <Box>
            <Text size="2" weight="bold" style={{ display: 'block', marginBottom: 8 }}>Description</Text>
            <TextArea variant="soft" placeholder="What's this event about?" aria-label="Description" value={description} onChange={(e) => setDescription(e.target.value)} style={{ minHeight: 90 }} />
          </Box>

          <Flex gap="3">
            <Box style={{ flex: 1 }}>
              <Text size="2" weight="bold" style={{ display: 'block', marginBottom: 8 }}>Starts</Text>
              <input type="datetime-local" value={startAt} onChange={(e) => setStartAt(e.target.value)} aria-label="Start date and time" style={{ width: '100%', padding: '8px 10px', borderRadius: 8, border: '1px solid var(--gray-6)', font: 'inherit' }} />
            </Box>
            <Box style={{ flex: 1 }}>
              <Text size="2" weight="bold" style={{ display: 'block', marginBottom: 8 }}>Ends</Text>
              <input type="datetime-local" value={endAt} onChange={(e) => setEndAt(e.target.value)} aria-label="End date and time" style={{ width: '100%', padding: '8px 10px', borderRadius: 8, border: '1px solid var(--gray-6)', font: 'inherit' }} />
            </Box>
          </Flex>
          <Text size="1" color="gray">Timezone: {timezone}</Text>

          <Box>
            <Text size="2" weight="bold" style={{ display: 'block', marginBottom: 8 }}>Venue</Text>
            <TextField.Root size="3" placeholder="Address or room" value={venue} onChange={(e) => setVenue(e.target.value)} aria-label="Venue" />
          </Box>
          <Box>
            <Text size="2" weight="bold" style={{ display: 'block', marginBottom: 8 }}>
              Meeting link <Text color="gray" weight="regular">(https, for online events)</Text>
            </Text>
            <TextField.Root size="3" placeholder="https://…" value={meetingUrl} onChange={(e) => setMeetingUrl(e.target.value)} aria-label="Meeting URL" />
          </Box>

          <Flex gap="3">
            <Box style={{ flex: 1 }}>
              <Text size="2" weight="bold" style={{ display: 'block', marginBottom: 8 }}>Category</Text>
              <Select.Root value={category} onValueChange={setCategory}>
                <Select.Trigger aria-label="Category" style={{ width: '100%' }} />
                <Select.Content>
                  {EVENT_CATEGORIES.map((c) => <Select.Item key={c} value={c}>{EVENT_CATEGORY_LABELS[c]}</Select.Item>)}
                </Select.Content>
              </Select.Root>
            </Box>
            <Box style={{ flex: 1 }}>
              <Text size="2" weight="bold" style={{ display: 'block', marginBottom: 8 }}>Type</Text>
              <Select.Root value={eventType} onValueChange={setEventType}>
                <Select.Trigger aria-label="Event type" style={{ width: '100%' }} />
                <Select.Content>
                  {EVENT_TYPES.map((t) => <Select.Item key={t} value={t}>{EVENT_TYPE_LABELS[t]}</Select.Item>)}
                </Select.Content>
              </Select.Root>
            </Box>
          </Flex>

          <Box>
            <Text size="2" weight="bold" style={{ display: 'block', marginBottom: 8 }}>Price</Text>
            <Flex gap="2">
              <Chip label="Free" selected={priceType === 'free'} onClick={() => setPriceType('free')} />
              <Chip label="Paid" selected={priceType === 'paid'} onClick={() => setPriceType('paid')} />
            </Flex>
          </Box>

          <Box>
            <Text size="2" weight="bold" style={{ display: 'block', marginBottom: 8 }}>
              Capacity <Text color="gray" weight="regular">(optional)</Text>
            </Text>
            <TextField.Root size="3" type="number" min="1" placeholder="No limit" value={capacity} onChange={(e) => setCapacity(e.target.value)} aria-label="Capacity" />
          </Box>

          <Box>
            <Text size="2" weight="bold" style={{ display: 'block', marginBottom: 8 }}>
              Tags <Text color="gray" weight="regular">(comma or newline separated)</Text>
            </Text>
            <TextField.Root size="3" placeholder="design, systems, career" value={tags} onChange={(e) => setTags(e.target.value)} aria-label="Tags" />
          </Box>

          {joinedCommunities.length > 0 && (
            <Box>
              <Text size="2" weight="bold" style={{ display: 'block', marginBottom: 8 }}>
                Host in a community <Text color="gray" weight="regular">(optional)</Text>
              </Text>
              <Select.Root value={communityId} onValueChange={setCommunityId}>
                <Select.Trigger aria-label="Host in a community" style={{ width: '100%' }} />
                <Select.Content>
                  <Select.Item value="none">Just me (Vinden event)</Select.Item>
                  {joinedCommunities.map((c) => <Select.Item key={c.id} value={c.id}>{c.name}</Select.Item>)}
                </Select.Content>
              </Select.Root>
            </Box>
          )}
        </Flex>
      </Flex>
    </PhoneShell>
  )
}
