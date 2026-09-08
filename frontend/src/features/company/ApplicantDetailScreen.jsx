import { useNavigate, useParams } from 'react-router-dom'
import { Flex, Text, Heading, IconButton, Button, Box } from '@radix-ui/themes'
import { ArrowLeftIcon, PersonIcon } from '@radix-ui/react-icons'
import PhoneShell from '../../components/PhoneShell.jsx'
import Chip from '../../components/Chip.jsx'
import { getApplicantById } from '../../data/companyDashboardData.js'

function ScoreBar({ label, percent }) {
  return (
    <Box>
      <Flex align="center" justify="between" mb="1">
        <Text size="2">{label}</Text>
        <Text size="2" color="gray">{percent}%</Text>
      </Flex>
      <Box style={{ height: 6, borderRadius: 999, background: 'var(--gray-4)', overflow: 'hidden' }}>
        <Box style={{ height: '100%', width: `${percent}%`, background: percent >= 70 ? 'var(--green-9)' : 'var(--amber-9)' }} />
      </Box>
    </Box>
  )
}

// Figma's "Job View / Applicant Detail" — the AI-scored candidate
// profile: overall match, a score breakdown, skills, portfolio, and
// experience/education, with Shortlist/Reject/Schedule Interview actions.
export default function ApplicantDetailScreen({ jobs, setJobs }) {
  const navigate = useNavigate()
  const { id: companyId, jobId, candidateId } = useParams()
  const job = jobs.find((j) => j.id === jobId)
  const applicant = getApplicantById(candidateId)

  if (!job || !applicant) {
    return (
      <PhoneShell>
        <Flex direction="column" align="center" justify="center" style={{ flex: 1 }} gap="3">
          <Text color="gray">Applicant not found.</Text>
        </Flex>
      </PhoneShell>
    )
  }

  const isShortlisted = job.shortlistedIds.includes(applicant.id)
  const isRejected = job.rejectedIds.includes(applicant.id)

  const updateJob = (patch) => setJobs((prev) => prev.map((j) => (j.id === job.id ? { ...j, ...patch(j) } : j)))

  const toggleShortlist = () =>
    updateJob((j) => ({
      shortlistedIds: isShortlisted ? j.shortlistedIds.filter((id) => id !== applicant.id) : [...j.shortlistedIds, applicant.id],
      rejectedIds: j.rejectedIds.filter((id) => id !== applicant.id),
    }))

  const toggleReject = () =>
    updateJob((j) => ({
      rejectedIds: isRejected ? j.rejectedIds.filter((id) => id !== applicant.id) : [...j.rejectedIds, applicant.id],
      shortlistedIds: j.shortlistedIds.filter((id) => id !== applicant.id),
    }))

  return (
    <PhoneShell>
      <Flex direction="column" pb="6">
        <Flex align="center" gap="3" px="5" py="3" flexShrink="0">
          <IconButton variant="ghost" color="gray" onClick={() => navigate(-1)} aria-label="Back">
            <ArrowLeftIcon width="20" height="20" />
          </IconButton>
          <Heading size="5">Applicant Detail</Heading>
        </Flex>

        <Flex direction="column" px="5" gap="5">
          <Flex align="center" gap="3">
            <Flex align="center" justify="center" style={{ width: 56, height: 56, borderRadius: '50%', background: applicant.avatarColor, flexShrink: 0 }}>
              <PersonIcon width="24" height="24" style={{ color: 'white' }} />
            </Flex>
            <Box style={{ minWidth: 0 }}>
              <Heading size="4">{applicant.name}</Heading>
              <Text size="2" color="gray">{applicant.role}</Text>
            </Box>
          </Flex>

          <Text size="2" color="gray">{applicant.bio}</Text>

          <Flex direction="column" gap="3">
            <Flex align="center" justify="between">
              <Heading size="4">Score Breakdown</Heading>
              <Text size="2" weight="bold" color="green">{applicant.matchPercent}% Match</Text>
            </Flex>
            <Flex direction="column" gap="3">
              {applicant.scoreBreakdown.map((s) => (
                <ScoreBar key={s.label} label={s.label} percent={s.percent} />
              ))}
            </Flex>
          </Flex>

          <Flex direction="column" gap="2">
            <Heading size="4">Skills & Expertise</Heading>
            <Flex gap="2" wrap="wrap">
              {applicant.skills.map((s) => (
                <Chip key={s} label={s} selected={false} />
              ))}
            </Flex>
          </Flex>

          {applicant.portfolio.length > 0 && (
            <Flex direction="column" gap="3">
              <Heading size="4">Work & Portfolio</Heading>
              {applicant.portfolio.map((p) => (
                <Box key={p.title}>
                  <Text size="2" weight="bold" style={{ display: 'block' }}>{p.title}</Text>
                  <Text size="1" color="gray">{p.type} · {p.date}</Text>
                </Box>
              ))}
            </Flex>
          )}

          {applicant.experience.length > 0 && (
            <Flex direction="column" gap="3">
              <Heading size="4">Experience</Heading>
              {applicant.experience.map((e) => (
                <Box key={e.role}>
                  <Text size="2" weight="bold" style={{ display: 'block' }}>{e.role}</Text>
                  <Text size="1" color="gray" style={{ display: 'block' }}>{e.company}</Text>
                  <Text size="1" color="gray">{e.duration}</Text>
                </Box>
              ))}
            </Flex>
          )}

          {applicant.education.length > 0 && (
            <Flex direction="column" gap="3">
              <Heading size="4">Education</Heading>
              {applicant.education.map((e) => (
                <Box key={e.school}>
                  <Text size="2" weight="bold" style={{ display: 'block' }}>{e.school}</Text>
                  <Text size="1" color="gray">{e.degree}</Text>
                </Box>
              ))}
            </Flex>
          )}

          <Flex gap="3" mt="2">
            <Button size="3" variant="soft" color="red" style={{ flex: 1 }} onClick={toggleReject}>
              {isRejected ? 'Rejected' : 'Reject'}
            </Button>
            <Button size="3" variant="soft" color="green" style={{ flex: 1 }} onClick={toggleShortlist}>
              {isShortlisted ? 'Shortlisted' : 'Shortlist'}
            </Button>
          </Flex>
          <Button
            size="3"
            style={{ width: '100%' }}
            onClick={() => navigate(`/company/${companyId}/dashboard/jobs/${job.id}/interviews/schedule/${applicant.id}`)}
          >
            Schedule Interview
          </Button>
        </Flex>
      </Flex>
    </PhoneShell>
  )
}
