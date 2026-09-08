import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Flex, Text, Heading, IconButton, TextField, Button, Box } from '@radix-ui/themes'
import { Cross2Icon, PersonIcon } from '@radix-ui/react-icons'
import PhoneShell from '../../components/PhoneShell.jsx'
import { getApplicantById } from '../../data/companyDashboardData.js'

// Figma's "Interview Request Candidate" — a schedule-interview sheet
// reached from either the Applicant Detail screen or an existing
// interview's "Reschedule" link.
export default function ScheduleInterviewScreen({ interviews, setInterviews }) {
  const navigate = useNavigate()
  const { jobId, candidateId } = useParams()
  const candidate = getApplicantById(candidateId)
  const existing = interviews.find((iv) => iv.jobId === jobId && iv.candidateId === candidateId)

  const [date, setDate] = useState(existing?.date || 'Mar 2024')
  const [time, setTime] = useState(existing?.time || '12:30 AM')
  const [requested, setRequested] = useState(false)

  if (!candidate) {
    return (
      <PhoneShell>
        <Flex direction="column" align="center" justify="center" style={{ flex: 1 }} gap="3">
          <Text color="gray">Candidate not found.</Text>
        </Flex>
      </PhoneShell>
    )
  }

  const handleRequest = () => {
    setInterviews((prev) => {
      if (existing) {
        return prev.map((iv) => (iv.id === existing.id ? { ...iv, date, time, status: 'upcoming' } : iv))
      }
      return [...prev, { id: `iv-${jobId}-${candidateId}`, candidateId, jobId, date, time, status: 'upcoming' }]
    })
    setRequested(true)
    setTimeout(() => navigate(-1), 900)
  }

  return (
    <PhoneShell>
      <Flex direction="column" style={{ flex: 1 }}>
        <Flex align="center" justify="between" px="5" py="3" flexShrink="0">
          <Heading size="4">Interviews</Heading>
          <IconButton variant="ghost" color="gray" onClick={() => navigate(-1)} aria-label="Close">
            <Cross2Icon width="18" height="18" />
          </IconButton>
        </Flex>

        <Flex direction="column" justify="end" style={{ flex: 1 }}>
          <Box
            px="5"
            py="5"
            style={{
              background: 'var(--color-panel-solid)',
              borderTopLeftRadius: 'var(--radius-6)',
              borderTopRightRadius: 'var(--radius-6)',
              boxShadow: '0 -4px 24px rgba(0,0,0,0.08)',
            }}
          >
            <Heading size="4" mb="4">Schedule Interview</Heading>

            <Flex align="center" gap="3" mb="5">
              <Flex align="center" justify="center" style={{ width: 44, height: 44, borderRadius: '50%', background: candidate.avatarColor, flexShrink: 0 }}>
                <PersonIcon width="20" height="20" style={{ color: 'white' }} />
              </Flex>
              <Box>
                <Text size="2" weight="bold" style={{ display: 'block' }}>{candidate.name}</Text>
                <Text size="1" color="gray">{candidate.role}</Text>
              </Box>
            </Flex>

            <Flex direction="column" gap="4">
              <Flex direction="column" gap="2">
                <Text size="2" weight="bold">Date</Text>
                <TextField.Root size="3" value={date} onChange={(e) => setDate(e.target.value)} aria-label="Date" />
              </Flex>
              <Flex direction="column" gap="2">
                <Text size="2" weight="bold">Time</Text>
                <TextField.Root size="3" value={time} onChange={(e) => setTime(e.target.value)} aria-label="Time" />
              </Flex>

              <Button size="3" mt="2" onClick={handleRequest} disabled={requested}>
                {requested ? 'Request Sent!' : 'Request Candidate'}
              </Button>
            </Flex>
          </Box>
        </Flex>
      </Flex>
    </PhoneShell>
  )
}
