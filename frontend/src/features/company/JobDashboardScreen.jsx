import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Flex, Text, Heading, IconButton, Button, Badge } from '@radix-ui/themes'
import { ArrowLeftIcon, PlusIcon, BookmarkIcon } from '@radix-ui/react-icons'
import PhoneShell from '../../components/PhoneShell.jsx'
import Chip from '../../components/Chip.jsx'
import { JOB_STATUS_TABS, POSTED_TIME_FILTERS } from '../../data/companyDashboardData.js'

const STATUS_COLOR = {
  active: 'green',
  draft: 'amber',
  closed: 'gray',
}

function JobDashboardCard({ job, navigate, companyId, onDelete }) {
  return (
    <Flex direction="column" gap="2" py="4" style={{ borderBottom: '1px solid var(--gray-4)' }}>
      <Flex align="center" justify="between">
        <Heading size="4">{job.title}</Heading>
      </Flex>
      <Text size="2" color="gray">{job.location} · {job.workMode} · {job.salary}</Text>
      <Flex align="center" gap="2">
        <Badge color={STATUS_COLOR[job.status]} variant="soft">{job.statusLabel}</Badge>
      </Flex>
      <Text size="1" color="gray">{job.postedLabel}</Text>
      <Flex gap="3" mt="1">
        {job.status === 'draft' ? (
          <>
            <Button size="2" color="red" variant="soft" style={{ flex: 1 }} onClick={() => onDelete(job.id)}>
              Delete
            </Button>
            <Button size="2" style={{ flex: 1 }} onClick={() => navigate(`/company/${companyId}/dashboard/new-job`, { state: { jobId: job.id } })}>
              Edit Job
            </Button>
          </>
        ) : (
          <>
            <Button size="2" variant="soft" color="gray" style={{ flex: 1 }}>
              <BookmarkIcon /> Save
            </Button>
            <Button size="2" style={{ flex: 1 }} onClick={() => navigate(`/company/${companyId}/dashboard/jobs/${job.id}`)}>
              View Job
            </Button>
          </>
        )}
      </Flex>
    </Flex>
  )
}

// Figma's "Job Panel" — the employer's list of posted roles, with a
// status filmstrip (All Jobs/Active/In Draft/Closed) and a cosmetic
// posted-time filter row (the mock data only carries label strings like
// "Posted 3 days ago", not real dates, so this filter is visual only —
// same simplification as elsewhere in the app where Figma's filter chips
// don't have real underlying data to filter).
export default function JobDashboardScreen({ jobs, setJobs }) {
  const navigate = useNavigate()
  const { id: companyId } = useParams()
  const [tab, setTab] = useState('All Jobs')
  const [timeFilter, setTimeFilter] = useState('All Time')

  const visibleJobs = jobs.filter((j) => {
    if (tab === 'All Jobs') return true
    if (tab === 'Active') return j.status === 'active'
    if (tab === 'In Draft') return j.status === 'draft'
    if (tab === 'Closed') return j.status === 'closed'
    return true
  })

  const handleDelete = (jobId) => setJobs((prev) => prev.filter((j) => j.id !== jobId))

  return (
    <PhoneShell>
      <Flex direction="column" pb="6">
        <Flex align="center" justify="between" px="5" py="3" flexShrink="0">
          <IconButton variant="ghost" color="gray" onClick={() => navigate(-1)} aria-label="Back">
            <ArrowLeftIcon width="20" height="20" />
          </IconButton>
          <Heading size="5">Job Panel</Heading>
          <IconButton variant="soft" radius="full" onClick={() => navigate(`/company/${companyId}/dashboard/new-job`)} aria-label="Post a new job">
            <PlusIcon />
          </IconButton>
        </Flex>

        <Flex align="center" gap="5" px="5" pb="3" style={{ borderBottom: '1px solid var(--gray-4)' }}>
          {JOB_STATUS_TABS.map((t) => (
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
                whiteSpace: 'nowrap',
              }}
            >
              {t}
            </Text>
          ))}
        </Flex>

        <Flex gap="2" px="5" py="3" wrap="wrap">
          {POSTED_TIME_FILTERS.map((f) => (
            <Chip key={f} label={f} selected={timeFilter === f} onClick={() => setTimeFilter(f)} />
          ))}
        </Flex>

        <Flex direction="column" px="5">
          {visibleJobs.length === 0 ? (
            <Text size="2" color="gray" style={{ display: 'block', padding: '32px 0', textAlign: 'center' }}>
              No jobs in this tab yet.
            </Text>
          ) : (
            visibleJobs.map((job) => (
              <JobDashboardCard key={job.id} job={job} navigate={navigate} companyId={companyId} onDelete={handleDelete} />
            ))
          )}
        </Flex>
      </Flex>
    </PhoneShell>
  )
}
