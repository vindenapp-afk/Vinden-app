import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Flex, Text, Heading, IconButton, TextField, Box } from '@radix-ui/themes'
import { ArrowLeftIcon, MagnifyingGlassIcon, ChevronRightIcon } from '@radix-ui/react-icons'
import PhoneShell from '../../components/PhoneShell.jsx'
import { getApplicantById } from '../../data/companyDashboardData.js'

// Figma's "Job View / Applicants" — the full list behind Job View's
// "View All" link.
export default function ApplicantsListScreen({ jobs }) {
  const navigate = useNavigate()
  const { id: companyId, jobId } = useParams()
  const [query, setQuery] = useState('')
  const job = jobs.find((j) => j.id === jobId)

  if (!job) {
    return (
      <PhoneShell>
        <Flex direction="column" align="center" justify="center" style={{ flex: 1 }} gap="3">
          <Text color="gray">Job not found.</Text>
        </Flex>
      </PhoneShell>
    )
  }

  const applicants = job.applicantIds
    .map(getApplicantById)
    .filter(Boolean)
    .filter((a) => a.name.toLowerCase().includes(query.toLowerCase()))

  return (
    <PhoneShell>
      <Flex direction="column" pb="6">
        <Flex align="center" gap="3" px="5" py="3" flexShrink="0">
          <IconButton variant="ghost" color="gray" onClick={() => navigate(-1)} aria-label="Back">
            <ArrowLeftIcon width="20" height="20" />
          </IconButton>
          <Heading size="5">Applicants</Heading>
        </Flex>

        <Box px="5" pb="3">
          <TextField.Root size="2" placeholder="Search applicants" value={query} onChange={(e) => setQuery(e.target.value)}>
            <TextField.Slot>
              <MagnifyingGlassIcon />
            </TextField.Slot>
          </TextField.Root>
        </Box>

        <Flex direction="column" px="5">
          {applicants.length === 0 ? (
            <Text size="2" color="gray">No applicants match your search.</Text>
          ) : (
            applicants.map((a) => (
              <Flex
                key={a.id}
                align="center"
                justify="between"
                py="3"
                className="tap-target"
                style={{ borderBottom: '1px solid var(--gray-4)' }}
                onClick={() => navigate(`/company/${companyId}/dashboard/jobs/${job.id}/applicants/${a.id}`)}
              >
                <Flex align="center" gap="3" style={{ minWidth: 0 }}>
                  <Flex align="center" justify="center" style={{ width: 40, height: 40, borderRadius: '50%', background: a.avatarColor, flexShrink: 0 }}>
                    <Text size="2" weight="bold" style={{ color: 'white' }}>
                      {a.name.split(' ').map((p) => p[0]).join('').slice(0, 2)}
                    </Text>
                  </Flex>
                  <Box style={{ minWidth: 0 }}>
                    <Text size="2" weight="bold" style={{ display: 'block' }}>{a.name}</Text>
                    <Text size="1" color="gray" style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{a.role}</Text>
                    <Text size="1" color="gray">{a.matchPercent}% Match</Text>
                  </Box>
                </Flex>
                <ChevronRightIcon style={{ color: 'var(--gray-8)' }} />
              </Flex>
            ))
          )}
        </Flex>
      </Flex>
    </PhoneShell>
  )
}
