import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Flex, Text, Heading, IconButton, Box, Badge } from '@radix-ui/themes'
import { ArrowLeftIcon } from '@radix-ui/react-icons'
import PhoneShell from '../../components/PhoneShell.jsx'
import { getApplicantById } from '../../data/companyDashboardData.js'

const TABS = ['Upcoming', 'Completed', 'Cancelled']

// Figma's "Interviews" — Upcoming/Completed/Cancelled tabs, a summary
// row, and a list of scheduled interviews for this job.
export default function InterviewsScreen({ interviews }) {
  const navigate = useNavigate()
  const { id: companyId, jobId } = useParams()
  const [tab, setTab] = useState('Upcoming')

  const jobInterviews = interviews.filter((iv) => iv.jobId === jobId)
  const counts = {
    Upcoming: jobInterviews.filter((iv) => iv.status === 'upcoming').length,
    Completed: jobInterviews.filter((iv) => iv.status === 'completed').length,
    Cancelled: jobInterviews.filter((iv) => iv.status === 'cancelled').length,
  }
  const statusKey = tab.toLowerCase()
  const visible = jobInterviews.filter((iv) => iv.status === statusKey)

  return (
    <PhoneShell>
      <Flex direction="column" pb="6">
        <Flex align="center" gap="3" px="5" py="3" flexShrink="0">
          <IconButton variant="ghost" color="gray" onClick={() => navigate(-1)} aria-label="Back">
            <ArrowLeftIcon width="20" height="20" />
          </IconButton>
          <Heading size="5">Interviews</Heading>
        </Flex>

        <Flex align="center" gap="5" px="5" pb="3" style={{ borderBottom: '1px solid var(--gray-4)' }}>
          {TABS.map((t) => (
            <Text
              key={t}
              size="2"
              weight="bold"
              className="tap-target"
              onClick={() => setTab(t)}
              style={{
                color: tab === t ? 'var(--accent-9)' : 'var(--gray-11)',
                paddingBottom: 8,
                borderBottom: tab === t ? '2px solid var(--accent-9)' : '2px solid transparent',
              }}
            >
              {t} ({counts[t]})
            </Text>
          ))}
        </Flex>

        <Flex gap="3" px="5" py="4">
          <Box style={{ flex: 1, background: 'var(--blue-3)', borderRadius: 'var(--radius-4)', padding: '14px 16px' }}>
            <Text size="6" weight="bold" style={{ display: 'block', color: 'var(--blue-11)' }}>{counts.Upcoming}</Text>
            <Text size="1" color="gray">Scheduled</Text>
          </Box>
          <Box style={{ flex: 1, background: 'var(--green-3)', borderRadius: 'var(--radius-4)', padding: '14px 16px' }}>
            <Text size="6" weight="bold" style={{ display: 'block', color: 'var(--green-11)' }}>{counts.Completed}</Text>
            <Text size="1" color="gray">Completed</Text>
          </Box>
        </Flex>

        <Flex direction="column" px="5" gap="3">
          {visible.length === 0 ? (
            <Text size="2" color="gray">No {tab.toLowerCase()} interviews.</Text>
          ) : (
            visible.map((iv) => {
              const candidate = getApplicantById(iv.candidateId)
              if (!candidate) return null
              return (
                <Flex key={iv.id} align="center" justify="between" py="2" style={{ borderBottom: '1px solid var(--gray-4)' }}>
                  <Flex align="center" gap="3" style={{ minWidth: 0 }}>
                    <Flex align="center" justify="center" style={{ width: 36, height: 36, borderRadius: '50%', background: candidate.avatarColor, flexShrink: 0 }}>
                      <Text size="2" weight="bold" style={{ color: 'white' }}>
                        {candidate.name.split(' ').map((p) => p[0]).join('').slice(0, 2)}
                      </Text>
                    </Flex>
                    <Box style={{ minWidth: 0 }}>
                      <Text size="2" weight="bold" style={{ display: 'block' }}>{candidate.name}</Text>
                      <Text size="1" color="gray">{candidate.role}</Text>
                    </Box>
                  </Flex>
                  <Flex direction="column" align="end" gap="1">
                    <Badge color={iv.status === 'upcoming' ? 'blue' : iv.status === 'completed' ? 'green' : 'gray'} variant="soft">
                      {iv.date} · {iv.time}
                    </Badge>
                    <Text
                      size="1"
                      color="accent"
                      className="tap-target"
                      onClick={() => navigate(`/company/${companyId}/dashboard/jobs/${jobId}/interviews/schedule/${candidate.id}`)}
                    >
                      Reschedule
                    </Text>
                  </Flex>
                </Flex>
              )
            })
          )}
        </Flex>
      </Flex>
    </PhoneShell>
  )
}
