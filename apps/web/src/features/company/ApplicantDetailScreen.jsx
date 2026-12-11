import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Flex, Text, Heading, IconButton, Button, Box, Badge, AlertDialog } from '@radix-ui/themes'
import { ArrowLeftIcon } from '@radix-ui/react-icons'
import PhoneShell from '../../components/PhoneShell.jsx'
import Chip from '../../components/Chip.jsx'
import QueryBoundary from '../../components/QueryBoundary.jsx'
import { useApplication, useApplicationActions } from '../../services/recruiting.hooks.js'
import { APPLICATION_ACTIONS, statusMeta, interviewTimeLabel } from '../../services/recruiting.js'
import { mapEvidence } from '../../services/evidence.js'
import EvidencePackage from '../../components/EvidencePackage.jsx'
import { goBack } from '../../utils/goBack.js'

function dateRange(a, b, current) {
  const f = (d) => (d ? new Date(d).toLocaleDateString(undefined, { month: 'short', year: 'numeric' }) : '')
  return [f(a), current ? 'Present' : f(b)].filter(Boolean).join(' – ')
}

function Body({ companyId, jobId, applicationId }) {
  const navigate = useNavigate()
  const { data } = useApplication(applicationId)
  const { setStatus } = useApplicationActions(applicationId, { companyId, jobId })
  const [confirming, setConfirming] = useState(null)
  const p = data.profile ?? {}
  const sm = statusMeta(data.status)
  // Final decisions are confirmed first: the candidate is notified at once.
  const choose = (act) => (act.to === 'rejected' || act.to === 'offered' ? setConfirming(act) : setStatus.mutate(act.to))

  return (
    <Flex direction="column" px="5" gap="5" pb="6">
      <Flex align="center" gap="3">
        <Box style={{ width: 56, height: 56, borderRadius: '50%', background: 'var(--gray-5)', flexShrink: 0 }} />
        <Box style={{ minWidth: 0 }}>
          <Text size="4" weight="bold" style={{ display: 'block' }}>{p.name || 'Candidate'}</Text>
          {p.headline && <Text as="div" size="2" color="gray">{p.headline}</Text>}
          {p.location && <Text as="div" size="1" color="gray">{p.location}</Text>}
        </Box>
      </Flex>

      <Flex align="center" gap="2">
        <Badge color={sm.color} variant="soft">{sm.label}</Badge>
        <Text size="1" color="gray">Applied {new Date(data.appliedAt).toLocaleDateString()}</Text>
        <Text size="1" color="gray">· {data.job?.roleTitle}</Text>
      </Flex>

      <Flex gap="2" wrap="wrap">
        {APPLICATION_ACTIONS.map((act) => (
          <Button
            key={act.to}
            size="2"
            variant="soft"
            color={act.color}
            disabled={setStatus.isPending || data.status === act.to}
            onClick={() => choose(act)}
          >
            {act.label}
          </Button>
        ))}
      </Flex>
      {setStatus.error && <Text size="2" color="red" role="alert">Could not change the status: {setStatus.error.message}</Text>}

      <AlertDialog.Root open={!!confirming} onOpenChange={(o) => !o && setConfirming(null)}>
        <AlertDialog.Content maxWidth="400px">
          <AlertDialog.Title>{confirming?.label}?</AlertDialog.Title>
          <AlertDialog.Description size="2">
            {p.name || 'The candidate'} is notified right away{confirming?.to === 'rejected' ? ' and the application closes' : ''}.
          </AlertDialog.Description>
          <Flex gap="3" mt="4" justify="end">
            <AlertDialog.Cancel>
              <Button variant="soft" color="gray">Cancel</Button>
            </AlertDialog.Cancel>
            <AlertDialog.Action>
              <Button color={confirming?.to === 'rejected' ? 'red' : undefined} onClick={() => { setStatus.mutate(confirming.to); setConfirming(null) }}>
                {confirming?.label}
              </Button>
            </AlertDialog.Action>
          </Flex>
        </AlertDialog.Content>
      </AlertDialog.Root>

      <Button size="3" onClick={() => navigate(`/company/${companyId}/dashboard/jobs/${jobId}/interviews/schedule/${applicationId}`)}>
        Schedule interview
      </Button>

      {(data.interviews ?? []).length > 0 && (
        <Box>
          <Heading as="h2" size="4" mb="2">Interviews</Heading>
          <Flex direction="column" gap="2">
            {data.interviews.map((iv) => (
              <Flex key={iv.id} align="center" justify="between" py="2" style={{ borderBottom: '1px solid var(--gray-4)' }}>
                <Text size="2">{interviewTimeLabel(iv.scheduledAt)} · {iv.mode}</Text>
                <Badge color={iv.status === 'cancelled' ? 'red' : iv.status === 'completed' ? 'green' : 'indigo'} variant="soft">
                  {iv.status}
                </Badge>
              </Flex>
            ))}
          </Flex>
        </Box>
      )}

      <EvidencePackage evidence={mapEvidence(data.evidence)} />

      <Box>
        <Heading as="h2" size="4" mb="1">Profile</Heading>
        <Text size="1" color="gray">From the candidate&apos;s live profile: self-reported and not verified, unlike the evidence above.</Text>
      </Box>

      {p.about && (
        <Box><Heading as="h2" size="4" mb="2">About</Heading><Text size="2" color="gray" style={{ whiteSpace: 'pre-wrap' }}>{p.about}</Text></Box>
      )}

      {(p.skills ?? []).length > 0 && (
        <Box>
          <Heading as="h2" size="4" mb="2">Skills</Heading>
          <Flex gap="2" wrap="wrap">{p.skills.map((s) => <Chip key={s} label={s} selected={false} />)}</Flex>
        </Box>
      )}

      {(p.experiences ?? []).length > 0 && (
        <Box>
          <Heading as="h2" size="4" mb="2">Experience</Heading>
          <Flex direction="column" gap="3">
            {p.experiences.map((e, i) => (
              <Box key={i}>
                <Text size="2" weight="bold" style={{ display: 'block' }}>{e.jobTitle}</Text>
                <Text size="1" color="gray">{[e.company, dateRange(e.startDate, e.endDate, e.isCurrent)].filter(Boolean).join(' · ')}</Text>
              </Box>
            ))}
          </Flex>
        </Box>
      )}

      {(p.educations ?? []).length > 0 && (
        <Box>
          <Heading as="h2" size="4" mb="2">Education</Heading>
          <Flex direction="column" gap="3">
            {p.educations.map((e, i) => (
              <Box key={i}>
                <Text size="2" weight="bold" style={{ display: 'block' }}>{e.institution}</Text>
                <Text size="1" color="gray">{[e.degree, e.course, dateRange(e.startDate, e.endDate)].filter(Boolean).join(' · ')}</Text>
              </Box>
            ))}
          </Flex>
        </Box>
      )}

      {(p.portfolios ?? []).length > 0 && (
        <Box>
          <Heading as="h2" size="4" mb="2">Work</Heading>
          <Flex direction="column" gap="2">
            {p.portfolios.map((w) => (
              <Text key={w.postId} size="2" asChild>
                <Link to={`/work/${w.postId}`} style={{ color: 'var(--accent-11)' }}>{w.title || 'Untitled work'}</Link>
              </Text>
            ))}
          </Flex>
        </Box>
      )}
    </Flex>
  )
}

export default function ApplicantDetailScreen() {
  const navigate = useNavigate()
  const { id: companyId, jobId, applicationId } = useParams()
  return (
    <PhoneShell>
      <Flex direction="column" pb="6">
        <Flex align="center" gap="3" px="5" py="3" flexShrink="0">
          <IconButton variant="ghost" color="gray" onClick={() => goBack(navigate)} aria-label="Back">
            <ArrowLeftIcon width="20" height="20" />
          </IconButton>
          <Heading size="5">Applicant</Heading>
        </Flex>
        <QueryBoundary
          key={applicationId}
          fallback={(err, retry) => (
            <Flex direction="column" align="center" justify="center" style={{ flex: 1 }} gap="3">
              <Text color="gray">{err?.message || 'Application not found.'}</Text>
              <Button variant="soft" onClick={retry}>Retry</Button>
            </Flex>
          )}
        >
          <Body companyId={companyId} jobId={jobId} applicationId={applicationId} />
        </QueryBoundary>
      </Flex>
    </PhoneShell>
  )
}
