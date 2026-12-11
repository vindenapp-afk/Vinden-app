import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Flex, Text, Heading, IconButton, TextField, Button, Box } from '@radix-ui/themes'
import { MagnifyingGlassIcon, Pencil1Icon, Cross1Icon } from '@radix-ui/react-icons'
import PhoneShell from '../../components/PhoneShell.jsx'
import BottomNav from '../../components/BottomNav.jsx'
import JobCard from '../../components/JobCard.jsx'
import QueryBoundary from '../../components/QueryBoundary.jsx'
import { useSearchToggle } from '../../hooks/useSearchToggle.js'
import {
  useJobFeed,
  useSavedJobs,
  useAppliedJobs,
  useJobPreferences,
  useToggleSaveJob,
} from '../../services/jobs.hooks.js'
import { EMPLOYMENT_LABELS, WORK_MODE_LABELS } from '../../services/jobs.js'
import emptyJobs from '../../assets/illustrations/empty-jobs.png'
import { useToast } from '../../state/ToastProvider.jsx'

const TABS = ['Discover', 'Saved', 'Applied']

function EmptyPrompt({ children }) {
  return (
    <Flex direction="column" align="center" justify="center" gap="2" py="9" px="5">
      <Text size="2" color="gray" align="center">{children}</Text>
    </Flex>
  )
}

function JobListTab({ tab, query }) {
  const navigate = useNavigate()
  const feed = tab === 'Discover' ? useJobFeed : tab === 'Saved' ? useSavedJobs : useAppliedJobs
  const { data, hasNextPage, fetchNextPage, isFetchingNextPage } = feed()
  const toggleSave = useToggleSaveJob()
  const toast = useToast()
  const saveFailed = () => toast('Could not update Saved. Try again.', { tone: 'error' })

  const savedIds = useMemo(() => new Set(data.jobs.filter((j) => j.isSaved).map((j) => j.id)), [data.jobs])
  const trimmed = query.trim().toLowerCase()
  const list = trimmed
    ? data.jobs.filter((j) => j.title.toLowerCase().includes(trimmed) || j.company.name.toLowerCase().includes(trimmed))
    : data.jobs

  if (list.length === 0) {
    return (
      <EmptyPrompt>
        {trimmed
          ? `No jobs match "${query.trim()}".`
          : tab === 'Saved'
            ? 'Jobs you save will show up here.'
            : tab === 'Applied'
              ? 'Jobs you apply to will show up here.'
              : 'No jobs to show yet — try broadening your preferences.'}
      </EmptyPrompt>
    )
  }

  return (
    <Flex direction="column" px="5">
      {list.map((job) => (
        <Box key={job.id}>
          <JobCard
            job={job}
            saved={savedIds.has(job.id)}
            onToggleSave={() => toggleSave.mutate({ id: job.id }, { onError: saveFailed })}
            onOpen={() => navigate(`/jobs/${job.id}`)}
          />
          {tab === 'Applied' && job.applicationId && (
            <Text size="1" asChild style={{ display: 'block', padding: '0 0 10px' }}>
              <Link to={`/jobs/applied/${job.applicationId}/evidence`} style={{ color: 'var(--accent-11)' }}>
                Evidence you shared
              </Link>
            </Text>
          )}
        </Box>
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

function JobsView() {
  const navigate = useNavigate()
  const [tab, setTab] = useState('Discover')
  const { searchOpen, query, setQuery, toggleSearch } = useSearchToggle()
  const { data: prefs } = useJobPreferences()

  if (!prefs.preferencesSet) {
    return (
      <Flex direction="column" px="5" pt="6" gap="5" align="center">
        <img src={emptyJobs} width="150" height="128" alt="" style={{ objectFit: "contain", maxWidth: "100%", opacity: 0.9 }} />
        <Flex direction="column" align="center" gap="2">
          <Heading size="4" align="center">Your next role is out there</Heading>
          <Text size="2" color="gray" align="center">
            Tell us the role, work mode and job types you want and we&apos;ll rank jobs that actually fit.
          </Text>
        </Flex>
        <Button size="3" onClick={() => navigate('/jobs/preferences')}>Set job preferences</Button>
      </Flex>
    )
  }

  const p = prefs.preferences
  const modeLine = (p.workModes ?? []).map((m) => WORK_MODE_LABELS[m] ?? m).join(', ')
  const typeLine = (p.jobTypes ?? []).map((t) => EMPLOYMENT_LABELS[t] ?? t).join(', ')

  return (
    <Flex direction="column" pt="1" gap="4" pb="4">
      <Flex align="center" justify="between" px="5">
        <Flex align="center" gap="4">
          {TABS.map((t) => (
            <Text
              key={t}
              size="3"
              weight="bold"
              className="tap-target"
              onClick={() => setTab(t)}
              style={{ color: tab === t ? 'var(--accent-9)' : 'var(--gray-11)' }}
            >
              {t}
            </Text>
          ))}
        </Flex>
        <IconButton variant="ghost" color="gray" aria-label={searchOpen ? 'Close search' : 'Search'} onClick={toggleSearch}>
          {searchOpen ? <Cross1Icon width="18" height="18" /> : <MagnifyingGlassIcon width="18" height="18" />}
        </IconButton>
      </Flex>

      {searchOpen && (
        <Box px="5">
          <TextField.Root size="2" autoFocus placeholder="Search jobs or companies" value={query} onChange={(e) => setQuery(e.target.value)}>
            <TextField.Slot><MagnifyingGlassIcon /></TextField.Slot>
          </TextField.Root>
        </Box>
      )}

      <Flex align="center" justify="between" px="5" gap="3">
        <Box style={{ minWidth: 0 }}>
          <Heading size="5">{p.role}</Heading>
          <Text size="2" color="gray">
            {modeLine || 'Any work mode'}{typeLine ? ` · ${typeLine}` : ''}
          </Text>
        </Box>
        <IconButton variant="soft" onClick={() => navigate('/jobs/preferences')} aria-label="Edit preferences" style={{ flexShrink: 0 }}>
          <Pencil1Icon />
        </IconButton>
      </Flex>

      <QueryBoundary key={tab}>
        <JobListTab tab={tab} query={query} />
      </QueryBoundary>

      {tab === 'Discover' && (
        <Flex align="center" justify="center" gap="2" px="5" pt="2">
          <Text size="2" color="gray">Hiring?</Text>
          <Text size="2" color="accent" weight="medium" className="tap-target" onClick={() => navigate('/company/new')}>
            Post a job
          </Text>
        </Flex>
      )}
    </Flex>
  )
}

export default function JobsScreen() {
  return (
    <PhoneShell footer={<BottomNav />}>
      <QueryBoundary>
        <JobsView />
      </QueryBoundary>
    </PhoneShell>
  )
}
