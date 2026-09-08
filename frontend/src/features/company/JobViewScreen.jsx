import { useNavigate, useParams } from 'react-router-dom'
import { Flex, Text, Heading, IconButton, Button, Box, DropdownMenu } from '@radix-ui/themes'
import { ArrowLeftIcon, ChevronDownIcon, DotsHorizontalIcon } from '@radix-ui/react-icons'
import PhoneShell from '../../components/PhoneShell.jsx'
import { getApplicantById } from '../../data/companyDashboardData.js'

function StatTile({ label, value, color }) {
  return (
    <Box style={{ flex: 1, background: `var(--${color}-3)`, borderRadius: 'var(--radius-4)', padding: '14px 16px' }}>
      <Text size="6" weight="bold" style={{ display: 'block', color: `var(--${color}-11)` }}>{value}</Text>
      <Text size="1" color="gray">{label}</Text>
    </Box>
  )
}

function ApplicantRow({ applicant, onOpen }) {
  return (
    <Flex align="center" justify="between" py="2" className="tap-target" onClick={onOpen}>
      <Flex align="center" gap="3" style={{ minWidth: 0 }}>
        <Flex align="center" justify="center" style={{ width: 36, height: 36, borderRadius: '50%', background: applicant.avatarColor, flexShrink: 0 }}>
          <Text size="2" weight="bold" style={{ color: 'white' }}>
            {applicant.name.split(' ').map((p) => p[0]).join('').slice(0, 2)}
          </Text>
        </Flex>
        <Box style={{ minWidth: 0 }}>
          <Text size="2" weight="bold" style={{ display: 'block' }}>{applicant.name}</Text>
          <Text size="1" color="gray" style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{applicant.role}</Text>
        </Box>
      </Flex>
      <IconButton variant="ghost" color="gray" size="1" aria-label="More">
        <DotsHorizontalIcon />
      </IconButton>
    </Flex>
  )
}

// Figma's "Job View" — a single posted job from the employer's side: a
// status dropdown, four stat tiles (Total Applicants/Shortlisted/In
// Review/Rejected, derived live from the job's applicant/shortlist/
// reject lists), a 5-row Applicants preview, and the Review/Interviews
// action row at the bottom.
export default function JobViewScreen({ jobs, setJobs }) {
  const navigate = useNavigate()
  const { id: companyId, jobId } = useParams()
  const job = jobs.find((j) => j.id === jobId)

  if (!job) {
    return (
      <PhoneShell>
        <Flex direction="column" align="center" justify="center" style={{ flex: 1 }} gap="3">
          <Text color="gray">Job not found.</Text>
          <Button onClick={() => navigate(`/company/${companyId}/dashboard`)}>Back to Job Panel</Button>
        </Flex>
      </PhoneShell>
    )
  }

  const applicants = job.applicantIds.map(getApplicantById).filter(Boolean)
  const shortlisted = job.shortlistedIds.length
  const rejected = job.rejectedIds.length
  const inReview = Math.max(applicants.length - shortlisted - rejected, 0)

  const setStatus = (status) => setJobs((prev) => prev.map((j) => (j.id === job.id ? { ...j, status } : j)))

  return (
    <PhoneShell>
      <Flex direction="column" pb="6">
        <Flex align="center" justify="between" px="5" py="3" flexShrink="0">
          <IconButton variant="ghost" color="gray" onClick={() => navigate(-1)} aria-label="Back">
            <ArrowLeftIcon width="20" height="20" />
          </IconButton>
          <Heading size="5">Job View</Heading>
          <Box style={{ width: 32 }} />
        </Flex>

        <Flex direction="column" px="5" gap="4">
          <Box>
            <Heading size="6">{job.title}</Heading>
            <Text size="2" color="gray" style={{ display: 'block' }}>{job.location} · {job.workMode} · {job.salary}</Text>
            <Flex align="center" gap="2" mt="1">
              <DropdownMenu.Root>
                <DropdownMenu.Trigger>
                  <Button size="1" variant="soft" color={job.status === 'active' ? 'green' : job.status === 'closed' ? 'gray' : 'amber'}>
                    {job.status === 'active' ? 'Active' : job.status === 'closed' ? 'Closed' : 'In Draft'} <ChevronDownIcon />
                  </Button>
                </DropdownMenu.Trigger>
                <DropdownMenu.Content>
                  <DropdownMenu.Item onClick={() => setStatus('active')}>Active</DropdownMenu.Item>
                  <DropdownMenu.Item onClick={() => setStatus('draft')}>In Draft</DropdownMenu.Item>
                  <DropdownMenu.Item onClick={() => setStatus('closed')}>Closed</DropdownMenu.Item>
                </DropdownMenu.Content>
              </DropdownMenu.Root>
              <Text size="1" color="gray">{job.postedLabel}</Text>
            </Flex>
          </Box>

          <Flex gap="3" wrap="wrap">
            <StatTile label="Total Applicants" value={applicants.length} color="blue" />
            <StatTile label="Shortlisted" value={shortlisted} color="green" />
          </Flex>
          <Flex gap="3" wrap="wrap">
            <StatTile label="In Review" value={inReview} color="amber" />
            <StatTile label="Rejected" value={rejected} color="red" />
          </Flex>

          <Flex align="center" justify="between" mt="2">
            <Heading size="4">Applicants</Heading>
            <Text size="2" color="accent" className="tap-target" onClick={() => navigate(`/company/${companyId}/dashboard/jobs/${job.id}/applicants`)}>
              View All
            </Text>
          </Flex>
          <Flex direction="column">
            {applicants.length === 0 ? (
              <Text size="2" color="gray">No applicants yet.</Text>
            ) : (
              applicants
                .slice(0, 5)
                .map((a) => (
                  <ApplicantRow
                    key={a.id}
                    applicant={a}
                    onOpen={() => navigate(`/company/${companyId}/dashboard/jobs/${job.id}/applicants/${a.id}`)}
                  />
                ))
            )}
          </Flex>

          <Flex gap="3" mt="2">
            <Button
              size="3"
              variant="soft"
              color="amber"
              style={{ flex: 1 }}
              onClick={() => navigate(`/company/${companyId}/dashboard/jobs/${job.id}/applicants`)}
            >
              Review
            </Button>
            <Button
              size="3"
              color="green"
              style={{ flex: 1, color: 'var(--gray-12)' }}
              onClick={() => navigate(`/company/${companyId}/dashboard/jobs/${job.id}/interviews`)}
            >
              Interviews
            </Button>
          </Flex>
        </Flex>
      </Flex>
    </PhoneShell>
  )
}
