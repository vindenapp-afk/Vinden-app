import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Flex, Text, Heading, IconButton, Box, Badge, Button } from '@radix-ui/themes'
import { ArrowLeftIcon } from '@radix-ui/react-icons'
import PhoneShell from '../../components/PhoneShell.jsx'
import Chip from '../../components/Chip.jsx'
import QueryBoundary from '../../components/QueryBoundary.jsx'
import { useCompanyInterviews } from '../../services/recruiting.hooks.js'
import { INTERVIEW_TABS, interviewTimeLabel } from '../../services/recruiting.js'
import { goBack } from '../../utils/goBack.js'

function List({ companyId, jobId, tab, navigate }) {
  const { data, hasNextPage, fetchNextPage, isFetchingNextPage } = useCompanyInterviews(companyId, tab)
  // The API lists interviews company-wide; scope to this job when we can.
  const rows = jobId ? data.interviews.filter((iv) => !iv.jobId || iv.jobId === jobId) : data.interviews

  if (rows.length === 0) {
    return <Text size="2" color="gray" style={{ padding: '32px 0', display: 'block', textAlign: 'center' }}>No {tab} interviews.</Text>
  }

  return (
    <Flex direction="column" px="5">
      {rows.map((iv) => (
        <Flex
          key={iv.interviewId}
          align="center"
          justify="between"
          py="3"
          className="tap-target"
          style={{ borderBottom: '1px solid var(--gray-4)' }}
          onClick={() => iv.applicationId && navigate(`/company/${companyId}/dashboard/jobs/${jobId}/applicants/${iv.applicationId}`)}
        >
          <Box style={{ minWidth: 0 }}>
            <Text size="2" weight="bold" style={{ display: 'block' }}>{iv.candidate?.name || 'Candidate'}</Text>
            <Text size="1" color="gray">{iv.roleTitle} · {interviewTimeLabel(iv.scheduledAt)}</Text>
          </Box>
          <Badge color={iv.mode === 'in_person' ? 'gray' : 'indigo'} variant="soft">{iv.mode}</Badge>
        </Flex>
      ))}
      {hasNextPage && (
        <Flex justify="center" py="4">
          <Button size="2" variant="soft" disabled={isFetchingNextPage} onClick={() => fetchNextPage()}>
            {isFetchingNextPage ? 'Loading…' : 'Load more'}
          </Button>
        </Flex>
      )}
    </Flex>
  )
}

export default function InterviewsScreen() {
  const navigate = useNavigate()
  const { id: companyId, jobId } = useParams()
  const [tab, setTab] = useState('upcoming')

  return (
    <PhoneShell>
      <Flex direction="column" pb="6">
        <Flex align="center" gap="3" px="5" py="3" flexShrink="0">
          <IconButton variant="ghost" color="gray" onClick={() => goBack(navigate)} aria-label="Back">
            <ArrowLeftIcon width="20" height="20" />
          </IconButton>
          <Heading size="5">Interviews</Heading>
        </Flex>

        <Flex gap="2" px="5" pb="1" style={{ overflowX: 'auto' }} className="no-scrollbar">
          {INTERVIEW_TABS.map((t) => (
            <Chip key={t.key} label={t.label} selected={tab === t.key} onClick={() => setTab(t.key)} />
          ))}
        </Flex>

        <QueryBoundary key={tab}>
          <List companyId={companyId} jobId={jobId} tab={tab} navigate={navigate} />
        </QueryBoundary>
      </Flex>
    </PhoneShell>
  )
}
