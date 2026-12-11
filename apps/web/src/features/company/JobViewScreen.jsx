import { useNavigate, useParams } from 'react-router-dom'
import { Flex, Text, Heading, IconButton, Button, Box, Badge } from '@radix-ui/themes'
import { ArrowLeftIcon } from '@radix-ui/react-icons'
import PhoneShell from '../../components/PhoneShell.jsx'
import QueryBoundary from '../../components/QueryBoundary.jsx'
import { useJobSummary } from '../../services/recruiting.hooks.js'
import { summaryStats, statusMeta, jobStatusMeta, postedLabel } from '../../services/recruiting.js'
import { goBack } from '../../utils/goBack.js'

function StatTile({ label, value, color }) {
  return (
    <Box style={{ flex: 1, background: `var(--${color === 'gray' ? 'gray' : color}-3)`, borderRadius: 'var(--radius-4)', padding: '14px 16px' }}>
      <Text size="6" weight="bold" style={{ display: 'block', color: `var(--${color === 'gray' ? 'gray' : color}-11)` }}>{value}</Text>
      <Text size="1" color="gray">{label}</Text>
    </Box>
  )
}

function JobViewBody({ companyId, jobId }) {
  const navigate = useNavigate()
  const { data } = useJobSummary(companyId, jobId)
  const job = data.job
  const meta = jobStatusMeta(job.status, job.urgency)
  const stats = summaryStats(data.counts)
  const preview = (data.applicants ?? []).slice(0, 5)

  return (
    <Flex direction="column" px="5" gap="5" pb="6">
      <Box>
        <Heading size="6">{job.roleTitle}</Heading>
        <Flex align="center" gap="2" mt="1">
          <Badge color={meta.color} variant="soft">{meta.label}</Badge>
          <Text size="1" color="gray">{postedLabel(job.postedAt, job.createdAt)}</Text>
        </Flex>
      </Box>

      <Flex gap="3" wrap="wrap">
        <StatTile {...stats[0]} />
        <StatTile {...stats[1]} />
      </Flex>
      <Flex gap="3" wrap="wrap">
        <StatTile {...stats[2]} />
        <StatTile {...stats[3]} />
      </Flex>

      <Box>
        <Flex align="center" justify="between" mb="2">
          <Heading as="h2" size="4">Applicants</Heading>
          <Text size="2" color="accent" className="tap-target" onClick={() => navigate(`/company/${companyId}/dashboard/jobs/${jobId}/applicants`)}>
            View all
          </Text>
        </Flex>
        {preview.length === 0 ? (
          <Text size="2" color="gray">No applicants yet.</Text>
        ) : (
          <Flex direction="column">
            {preview.map((a) => {
              const sm = statusMeta(a.status)
              return (
                <Flex
                  key={a.applicationId}
                  align="center"
                  justify="between"
                  py="3"
                  className="tap-target"
                  style={{ borderBottom: '1px solid var(--gray-4)' }}
                  onClick={() => navigate(`/company/${companyId}/dashboard/jobs/${jobId}/applicants/${a.applicationId}`)}
                >
                  <Flex align="center" gap="3" style={{ minWidth: 0 }}>
                    <Box style={{ width: 36, height: 36, borderRadius: '50%', background: 'var(--gray-5)', flexShrink: 0 }} />
                    <Box style={{ minWidth: 0 }}>
                      <Text size="2" weight="bold" style={{ display: 'block' }}>{a.applicant?.name || 'Candidate'}</Text>
                      <Text size="1" color="gray">{a.applicant?.currentRole || a.applicant?.headline || ''}</Text>
                    </Box>
                  </Flex>
                  <Badge color={sm.color} variant="soft">{sm.label}</Badge>
                </Flex>
              )
            })}
          </Flex>
        )}
      </Box>

      <Button size="3" onClick={() => navigate(`/company/${companyId}/dashboard/jobs/${jobId}/interviews`)}>
        View interviews
      </Button>
    </Flex>
  )
}

export default function JobViewScreen() {
  const { id: companyId, jobId } = useParams()
  const navigate = useNavigate()
  return (
    <PhoneShell>
      <Flex direction="column" pb="6">
        <Flex align="center" gap="3" px="5" py="3" flexShrink="0">
          <IconButton variant="ghost" color="gray" onClick={() => goBack(navigate)} aria-label="Back">
            <ArrowLeftIcon width="20" height="20" />
          </IconButton>
          <Heading size="5">Job View</Heading>
        </Flex>
        <QueryBoundary
          key={jobId}
          fallback={(err, retry) => (
            <Flex direction="column" align="center" justify="center" style={{ flex: 1 }} gap="3">
              <Text color="gray">{err?.message || 'Job not found.'}</Text>
              <Button variant="soft" onClick={retry}>Retry</Button>
            </Flex>
          )}
        >
          <JobViewBody companyId={companyId} jobId={jobId} />
        </QueryBoundary>
      </Flex>
    </PhoneShell>
  )
}
