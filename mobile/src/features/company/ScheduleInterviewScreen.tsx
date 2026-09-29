import { useState } from 'react'
import { ScrollView } from 'react-native'
import { router } from 'expo-router'
import { Box, Text, IconButton, TextField, TextArea, Button, Tag } from '@hatch/ui'
import { useApplicationActions } from '../../services/recruiting.hooks'
import { INTERVIEW_MODES } from '../../services/recruiting'

function plusHours(n: number) {
  const d = new Date(Date.now() + n * 3600_000)
  d.setSeconds(0, 0)
  const pad = (x: number) => String(x).padStart(2, '0')
  return {
    date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`,
    time: `${pad(d.getHours())}:${pad(d.getMinutes())}`,
  }
}

// Port of frontend/src/features/company/ScheduleInterviewScreen.jsx — the
// native HTML datetime-local input becomes two plain text fields (date +
// time), matching the "YYYY-MM-DD" convention already used for experience/
// education dates on mobile (no native date-picker dependency).
export default function ScheduleInterviewScreen({ companyId, jobId, applicationId }: { companyId: string; jobId: string; applicationId: string }) {
  const { schedule } = useApplicationActions(applicationId, { companyId, jobId })
  const initial = plusHours(48)

  const [date, setDate] = useState(initial.date)
  const [time, setTime] = useState(initial.time)
  const [duration, setDuration] = useState('30')
  const [mode, setMode] = useState('online')
  const [locationOrLink, setLocationOrLink] = useState('')
  const [notes, setNotes] = useState('')
  const [error, setError] = useState('')

  const iso = (() => {
    const d = new Date(`${date}T${time || '00:00'}`)
    return Number.isNaN(d.getTime()) ? null : d.toISOString()
  })()
  const canSubmit = !!iso && Number(duration) >= 1 && !schedule.isPending

  const submit = () => {
    if (!canSubmit) {
      setError('Pick a valid date, time and duration.')
      return
    }
    setError('')
    schedule.mutate(
      {
        scheduledAt: iso,
        durationMinutes: Math.round(Number(duration)),
        mode,
        ...(locationOrLink.trim() ? { locationOrLink: locationOrLink.trim() } : {}),
        ...(notes.trim() ? { notes: notes.trim() } : {}),
      },
      {
        onSuccess: () => router.back(),
        onError: (err: any) => setError(err?.message || 'Could not schedule the interview.'),
      },
    )
  }

  return (
    <Box flex={1} backgroundColor="bg">
      <Box flexDirection="row" alignItems="center" justifyContent="space-between" paddingHorizontal={4} paddingVertical={3} borderBottomWidth={1} style={{ borderColor: 'rgba(0,0,0,0.08)' }}>
        <IconButton name="close" accessibilityLabel="Close" variant="ghost" color="neutral" onPress={() => router.back()} />
        <Text variant="title">Schedule Interview</Text>
        <Button size={2} disabled={!canSubmit} onPress={submit}>{schedule.isPending ? 'Scheduling…' : 'Schedule'}</Button>
      </Box>

      <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 16, paddingBottom: 48, gap: 20 }}>
        {error ? <Text variant="caption" color="dangerText">{error}</Text> : null}

        <Box gap={2}>
          <Text variant="label">Date (YYYY-MM-DD)</Text>
          <TextField size={3} value={date} onChangeText={setDate} placeholder="2026-10-01" accessibilityLabel="Interview date" />
        </Box>

        <Box gap={2}>
          <Text variant="label">Time (HH:MM, 24h)</Text>
          <TextField size={3} value={time} onChangeText={setTime} placeholder="14:30" accessibilityLabel="Interview time" />
        </Box>

        <Box gap={2}>
          <Text variant="label">Duration (minutes)</Text>
          <TextField size={3} keyboardType="numeric" value={duration} onChangeText={setDuration} accessibilityLabel="Duration in minutes" />
        </Box>

        <Box gap={2}>
          <Text variant="label">Mode</Text>
          <Box flexDirection="row" gap={2}>
            {INTERVIEW_MODES.map((m: any) => (
              <Tag key={m.key} selected={mode === m.key} onPress={() => setMode(m.key)}>{m.label}</Tag>
            ))}
          </Box>
        </Box>

        <Box gap={2}>
          <Text variant="label">{mode === 'online' ? 'Meeting link' : 'Location'} (optional)</Text>
          <TextField size={3} value={locationOrLink} onChangeText={setLocationOrLink} placeholder={mode === 'online' ? 'https://…' : 'Office address'} accessibilityLabel="Location or link" />
        </Box>

        <Box gap={2}>
          <Text variant="label">Notes (optional)</Text>
          <TextArea variant="soft" size={3} value={notes} onChangeText={setNotes} placeholder="Anything the panel should know" accessibilityLabel="Notes" />
        </Box>
      </ScrollView>
    </Box>
  )
}
