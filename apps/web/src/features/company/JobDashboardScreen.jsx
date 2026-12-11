import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Flex, Text, Heading, IconButton, Button, Badge, DropdownMenu } from '@radix-ui/themes'
import { ArrowLeftIcon, PlusIcon, DotsHorizontalIcon } from '@radix-ui/react-icons'
import PhoneShell from '../../components/PhoneShell.jsx'
import Chip from '../../components/Chip.jsx'
import QueryBoundary from '../../components/QueryBoundary.jsx'
import { useJobPanel, useJobPanelActions } from '../../services/recruiting.hooks.js'
import { PANEL_TABS, PANEL_WINDOWS, jobStatusMeta, postedLabel } from '../../services/recruiting.js'
import { goBack } from '../../utils/goBack.js'

function PanelJobCard({ companyId, job, navigate, actions }) {
  const meta = jobStatusMeta(job.status, job.urgency)
  return (
    <Flex direction="column" gap="2" py="4" style={{ borderBottom: '1px solid var(--gray-4)' }}>
      <Flex align="center" justify="between">
        <Heading as="h2" size="4" className="tap-target" onClick={() => navigate(`/company/${companyId}/dashboard/jobs/${job.jobId}`)}>
          {job.roleTitle}
        </Heading>
        <DropdownMenu.Root>
          <DropdownMenu.Trigger>
            <IconButton variant="ghost" color="gray" aria-label="Job actions"><DotsHorizontalIcon /></IconButton>
          </DropdownMenu.Trigger>
          <DropdownMenu.Content align="end">
            {job.status !== 'active' && <DropdownMenu.Item onClick={() => actions.setStatus.mutate({ jobId: job.jobId, to: 'active' })}>Set active</DropdownMenu.Item>}
            {job.status === 'active' && <DropdownMenu.Item onClick={() => actions.setStatus.mutate({ jobId: job.jobId, to: 'paused' })}>Pause hiring</DropdownMenu.Item>}
            {job.status !== 'closed' && <DropdownMenu.Item onClick={() => actions.setStatus.mutate({ jobId: job.jobId, to: 'closed' })}>Close</DropdownMenu.Item>}
            <DropdownMenu.Separator />
            <DropdownMenu.Item color="red" onClick={() => actions.remove.mutate(job.jobId)}>Delete</DropdownMenu.Item>
          </DropdownMenu.Content>
        </DropdownMenu.Root>
      </Flex>
      <Flex align="center" gap="2">
        <Badge color={meta.color} variant="soft">{meta.label}</Badge>
        <Text size="1" color="gray">{postedLabel(job.postedAt, job.createdAt)}</Text>
      </Flex>
      <Flex align="center" justify="between">
        <Text size="2" color="gray">{job.applicantCount} applicant{job.applicantCount === 1 ? '' : 's'}</Text>
        <Button size="1" variant="soft" onClick={() => navigate(`/company/${companyId}/dashboard/jobs/${job.jobId}/applicants`)}>
          View applicants
        </Button>
      </Flex>
    </Flex>
  )
}

function DashboardBody({ companyId }) {
  const navigate = useNavigate()
  const [tab, setTab] = useState('all')
  const [window, setWindow] = useState('all')
  const actions = useJobPanelActions(companyId)

  return (
    <>
      <Flex gap="2" px="5" style={{ overflowX: 'auto' }} className="no-scrollbar">
        {PANEL_TABS.map((t) => (
          <Chip key={t.key} label={t.label} selected={tab === t.key} onClick={() => setTab(t.key)} />
        ))}
      </Flex>
      <Flex gap="2" px="5" style={{ overflowX: 'auto' }} className="no-scrollbar">
        {PANEL_WINDOWS.map((w) => (
          <Chip key={w.key} label={w.label} selected={window === w.key} onClick={() => setWindow(w.key)} />
        ))}
      </Flex>
      <QueryBoundary key={`${tab}-${window}`}>
        <PanelList companyId={companyId} tab={tab} window={window} navigate={navigate} actions={actions} />
      </QueryBoundary>
    </>
  )
}

function PanelList({ companyId, tab, window, navigate, actions }) {
  const { data, hasNextPage, fetchNextPage, isFetchingNextPage } = useJobPanel(companyId, tab, window)
  if (data.jobs.length === 0) {
    return (
      <Flex direction="column" align="center" py="9" px="5" gap="3">
        <Text size="2" color="gray" align="center">No jobs in this view.</Text>
        <Button size="2" onClick={() => navigate(`/company/${companyId}/dashboard/new-job`)}>Post a job</Button>
      </Flex>
    )
  }
  return (
    <Flex direction="column" px="5">
      {data.jobs.map((job) => (
        <PanelJobCard key={job.jobId} companyId={companyId} job={job} navigate={navigate} actions={actions} />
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

export default function JobDashboardScreen() {
  const { id: companyId } = useParams()
  const navigate = useNavigate()
  return (
    <PhoneShell>
      <Flex direction="column" pb="6">
        <Flex align="center" justify="between" px="5" py="3" flexShrink="0">
          <Flex align="center" gap="3">
            <IconButton variant="ghost" color="gray" onClick={() => goBack(navigate)} aria-label="Back">
              <ArrowLeftIcon width="20" height="20" />
            </IconButton>
            <Heading size="5">Job Dashboard</Heading>
          </Flex>
          <Button size="2" onClick={() => navigate(`/company/${companyId}/dashboard/new-job`)}>
            <PlusIcon /> New
          </Button>
        </Flex>
        <QueryBoundary
          fallback={(err, retry) => (
            <Flex direction="column" align="center" justify="center" style={{ flex: 1 }} gap="3" px="6">
              <Text color="gray">{err?.message || 'You don’t have recruiter access to this company.'}</Text>
              <Button variant="soft" onClick={retry}>Retry</Button>
            </Flex>
          )}
        >
          <DashboardBody companyId={companyId} />
        </QueryBoundary>
      </Flex>
    </PhoneShell>
  )
}
