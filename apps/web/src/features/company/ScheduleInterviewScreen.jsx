import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Flex, Text, Heading, IconButton, TextField, TextArea, Button, Box, Callout } from '@radix-ui/themes'
import { Cross2Icon, ExclamationTriangleIcon } from '@radix-ui/react-icons'
import PhoneShell from '../../components/PhoneShell.jsx'
import Chip from '../../components/Chip.jsx'
import { useApplicationActions } from '../../services/recruiting.hooks.js'
import { INTERVIEW_MODES } from '../../services/recruiting.js'
import { goBack } from '../../utils/goBack.js'

function plusHours(n) {
  const d = new Date(Date.now() + n * 3600_000)
  d.setSeconds(0, 0)
  const pad = (x) => String(x).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

export default function ScheduleInterviewScreen() {
  const navigate = useNavigate()
  const { id: companyId, jobId, applicationId } = useParams()
  const { schedule } = useApplicationActions(applicationId, { companyId, jobId })

  const [when, setWhen] = useState(plusHours(48))
  const [duration, setDuration] = useState(30)
  const [mode, setMode] = useState('online')
  const [locationOrLink, setLocationOrLink] = useState('')
  const [notes, setNotes] = useState('')
  const [error, setError] = useState(null)

  const iso = (() => {
    const d = new Date(when)
    return Number.isNaN(d.getTime()) ? null : d.toISOString()
  })()
  const canSubmit = !!iso && Number(duration) >= 1 && !schedule.isPending

  const submit = () => {
    if (!canSubmit) {
      setError('Pick a valid date, time and duration.')
      return
    }
    setError(null)
    schedule.mutate(
      {
        scheduledAt: iso,
        durationMinutes: Math.round(Number(duration)),
        mode,
        ...(locationOrLink.trim() ? { locationOrLink: locationOrLink.trim() } : {}),
        ...(notes.trim() ? { notes: notes.trim() } : {}),
      },
      {
        onSuccess: () => goBack(navigate),
        onError: (err) => setError(err?.message || 'Could not schedule the interview.'),
      },
    )
  }

  return (
    <PhoneShell>
      <Flex direction="column" style={{ flex: 1 }}>
        <Flex align="center" justify="between" px="4" py="3" flexShrink="0" style={{ borderBottom: '1px solid var(--gray-4)' }}>
          <IconButton variant="ghost" color="gray" onClick={() => goBack(navigate)} aria-label="Close">
            <Cross2Icon width="20" height="20" />
          </IconButton>
          <Heading as="h2" size="4">Schedule Interview</Heading>
          <Button size="2" disabled={!canSubmit} onClick={submit}>
            {schedule.isPending ? 'Scheduling…' : 'Schedule'}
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
            <Text size="2" weight="bold" style={{ display: 'block', marginBottom: 8 }}>Date &amp; time</Text>
            <input
              type="datetime-local"
              value={when}
              onChange={(e) => setWhen(e.target.value)}
              aria-label="Interview date and time"
              style={{ width: '100%', padding: '8px 10px', borderRadius: 8, border: '1px solid var(--gray-6)', font: 'inherit' }}
            />
          </Box>

          <Box>
            <Text size="2" weight="bold" style={{ display: 'block', marginBottom: 8 }}>Duration (minutes)</Text>
            <TextField.Root size="3" type="number" min="1" max="480" value={duration} onChange={(e) => setDuration(e.target.value)} aria-label="Duration in minutes" />
          </Box>

          <Box>
            <Text size="2" weight="bold" style={{ display: 'block', marginBottom: 8 }}>Mode</Text>
            <Flex gap="2">
              {INTERVIEW_MODES.map((m) => (
                <Chip key={m.key} label={m.label} selected={mode === m.key} onClick={() => setMode(m.key)} />
              ))}
            </Flex>
          </Box>

          <Box>
            <Text size="2" weight="bold" style={{ display: 'block', marginBottom: 8 }}>
              {mode === 'online' ? 'Meeting link' : 'Location'} <Text color="gray" weight="regular">(optional)</Text>
            </Text>
            <TextField.Root size="3" value={locationOrLink} onChange={(e) => setLocationOrLink(e.target.value)} placeholder={mode === 'online' ? 'https://…' : 'Office address'} aria-label="Location or link" />
          </Box>

          <Box>
            <Text size="2" weight="bold" style={{ display: 'block', marginBottom: 8 }}>Notes <Text color="gray" weight="regular">(optional)</Text></Text>
            <TextArea variant="soft" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Anything the panel should know" aria-label="Notes" style={{ minHeight: 70 }} />
          </Box>
        </Flex>
      </Flex>
    </PhoneShell>
  )
}
