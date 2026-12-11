import { useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Flex, Text, Heading, IconButton, TextField, Box, Badge, Button } from '@radix-ui/themes'
import { ArrowLeftIcon, MagnifyingGlassIcon, ChevronRightIcon } from '@radix-ui/react-icons'
import PhoneShell from '../../components/PhoneShell.jsx'
import Chip from '../../components/Chip.jsx'
import QueryBoundary from '../../components/QueryBoundary.jsx'
import { useApplicants } from '../../services/recruiting.hooks.js'
import { APPLICANT_TABS, statusMeta } from '../../services/recruiting.js'
import { goBack } from '../../utils/goBack.js'

function List({ companyId, jobId, status, query, navigate }) {
  const { data, hasNextPage, fetchNextPage, isFetchingNextPage } = useApplicants(companyId, jobId, status)
  const rows = useMemo(() => {
    const q = query.trim().toLowerCase()
    return q ? data.applicants.filter((a) => (a.applicant?.name || '').toLowerCase().includes(q)) : data.applicants
  }, [data.applicants, query])

  if (rows.length === 0) {
    return <Text size="2" color="gray" style={{ padding: '32px 0', display: 'block', textAlign: 'center' }}>No applicants in this view.</Text>
  }

  return (
    <Flex direction="column" px="5">
      {rows.map((a) => {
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
              <Box style={{ width: 40, height: 40, borderRadius: '50%', background: 'var(--gray-5)', flexShrink: 0 }} />
              <Box style={{ minWidth: 0 }}>
                <Text size="2" weight="bold" style={{ display: 'block' }}>{a.applicant?.name || 'Candidate'}</Text>
                <Text size="1" color="gray">{a.applicant?.currentRole || a.applicant?.headline || ''}</Text>
              </Box>
            </Flex>
            <Flex align="center" gap="2" style={{ flexShrink: 0 }}>
              <Badge color={sm.color} variant="soft">{sm.label}</Badge>
              <ChevronRightIcon style={{ color: 'var(--gray-8)' }} />
            </Flex>
          </Flex>
        )
      })}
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

export default function ApplicantsListScreen() {
  const navigate = useNavigate()
  const { id: companyId, jobId } = useParams()
  const [status, setStatus] = useState('all')
  const [query, setQuery] = useState('')

  return (
    <PhoneShell>
      <Flex direction="column" pb="6">
        <Flex align="center" gap="3" px="5" py="3" flexShrink="0">
          <IconButton variant="ghost" color="gray" onClick={() => goBack(navigate)} aria-label="Back">
            <ArrowLeftIcon width="20" height="20" />
          </IconButton>
          <Heading size="5">Applicants</Heading>
        </Flex>

        <Box px="5" pb="3">
          <TextField.Root size="2" placeholder="Search applicants" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search applicants">
            <TextField.Slot><MagnifyingGlassIcon /></TextField.Slot>
          </TextField.Root>
        </Box>

        <Flex gap="2" px="5" pb="1" style={{ overflowX: 'auto' }} className="no-scrollbar">
          {APPLICANT_TABS.map((t) => (
            <Chip key={t.key} label={t.label} selected={status === t.key} onClick={() => setStatus(t.key)} />
          ))}
        </Flex>

        <QueryBoundary key={`${jobId}-${status}`}>
          <List companyId={companyId} jobId={jobId} status={status} query={query} navigate={navigate} />
        </QueryBoundary>
      </Flex>
    </PhoneShell>
  )
}
