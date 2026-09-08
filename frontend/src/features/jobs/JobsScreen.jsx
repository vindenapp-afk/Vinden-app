import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Flex, Text, Heading, IconButton, TextField, Button, Box } from '@radix-ui/themes'
import { MagnifyingGlassIcon, Pencil1Icon, RocketIcon, Cross1Icon } from '@radix-ui/react-icons'
import PhoneShell from '../../components/PhoneShell.jsx'
import BottomNav from '../../components/BottomNav.jsx'
import JobCard from '../../components/JobCard.jsx'
import Chip from '../../components/Chip.jsx'
import { JOB_TABS, JOBS, JOB_TYPE_OPTIONS, WORK_PREFERENCE_OPTIONS } from '../../data/jobsData.js'
import { useSearchToggle } from '../../hooks/useSearchToggle.js'

function JobsEmptyState({ onSeekJobs }) {
  const [role, setRole] = useState('Product Designer')
  const [workPreference, setWorkPreference] = useState(['On Site', 'Hybrid'])
  const [jobType, setJobType] = useState(['Full Time', 'Contract'])

  const toggle = (arr, setArr, value) => {
    setArr(arr.includes(value) ? arr.filter((v) => v !== value) : [...arr, value])
  }

  return (
    <PhoneShell>
      <Flex direction="column" px="5" pt="6" gap="5">
        <Flex align="center" justify="center" py="4">
          <Flex
            align="center"
            justify="center"
            style={{ width: 140, height: 140, borderRadius: '50%', background: 'var(--accent-3)' }}
          >
            <RocketIcon width="56" height="56" style={{ color: 'var(--accent-9)' }} />
          </Flex>
        </Flex>

        <Flex direction="column" align="center" gap="2">
          <Heading size="6" align="center">
            Your next role is out there
          </Heading>
          <Text size="2" color="gray" align="center">
            Tell us what you're looking for and we'll surface jobs that actually fit role, city, and salary range.
          </Text>
        </Flex>

        <Flex direction="column" gap="2">
          <Text size="2" weight="bold">
            Job Role
          </Text>
          <TextField.Root size="3" value={role} onChange={(e) => setRole(e.target.value)} placeholder="e.g. Product Designer" />
        </Flex>

        <Flex direction="column" gap="2">
          <Text size="2" weight="bold">
            Work Preference
          </Text>
          <Flex gap="2" wrap="wrap">
            {WORK_PREFERENCE_OPTIONS.map((o) => (
              <Chip key={o} label={o} selected={workPreference.includes(o)} onClick={() => toggle(workPreference, setWorkPreference, o)} />
            ))}
          </Flex>
        </Flex>

        <Flex direction="column" gap="2">
          <Text size="2" weight="bold">
            Job Type
          </Text>
          <Flex gap="2" wrap="wrap">
            {JOB_TYPE_OPTIONS.map((o) => (
              <Chip key={o} label={o} selected={jobType.includes(o)} onClick={() => toggle(jobType, setJobType, o)} />
            ))}
          </Flex>
        </Flex>

        <Button size="3" mt="2" mb="6" disabled={!role.trim()} onClick={() => onSeekJobs({ role: role.trim(), workPreference, jobType })}>
          Seek Jobs
        </Button>
      </Flex>
    </PhoneShell>
  )
}

export default function JobsScreen({ profile, setProfile }) {
  const navigate = useNavigate()
  const [tab, setTab] = useState('Discover')
  const { searchOpen, query, setQuery, toggleSearch } = useSearchToggle()

  const savedIds = profile?.savedJobIds || []
  const appliedIds = profile?.appliedJobIds || []
  const preferences = profile?.jobPreferences

  // Reads the previous saved ids from the updater's own `p` (matching the
  // same fix in JobDetailScreen) rather than the outer `savedIds`, which is
  // only for rendering this screen's own lists.
  const toggleSave = (id) => {
    setProfile?.((p) => {
      const ids = p?.savedJobIds || []
      return { ...p, savedJobIds: ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id] }
    })
  }

  if (!preferences) {
    return <JobsEmptyState onSeekJobs={(prefs) => setProfile?.((p) => ({ ...p, jobPreferences: prefs }))} />
  }

  const list = tab === 'Discover' ? JOBS : tab === 'Saved' ? JOBS.filter((j) => savedIds.includes(j.id)) : JOBS.filter((j) => appliedIds.includes(j.id))
  const trimmedQuery = query.trim().toLowerCase()
  const filteredList = trimmedQuery
    ? list.filter((j) => j.title.toLowerCase().includes(trimmedQuery) || j.company.name.toLowerCase().includes(trimmedQuery))
    : list

  return (
    <PhoneShell footer={<BottomNav />}>
      <Flex direction="column" pt="1" gap="4" pb="4">
        <Flex align="center" justify="between" px="5">
          <Flex align="center" gap="4">
            {JOB_TABS.map((t) => (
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
          <IconButton
            variant="ghost"
            color="gray"
            aria-label={searchOpen ? 'Close search' : 'Search'}
            onClick={toggleSearch}
          >
            {searchOpen ? <Cross1Icon width="18" height="18" /> : <MagnifyingGlassIcon width="18" height="18" />}
          </IconButton>
        </Flex>

        {searchOpen && (
          <Box px="5">
            <TextField.Root size="2" autoFocus placeholder="Search jobs or companies" value={query} onChange={(e) => setQuery(e.target.value)}>
              <TextField.Slot>
                <MagnifyingGlassIcon />
              </TextField.Slot>
            </TextField.Root>
          </Box>
        )}

        <Flex align="center" justify="between" px="5" gap="3">
          <Box style={{ minWidth: 0 }}>
            <Heading size="5">{preferences.role}</Heading>
            <Text size="2" color="gray">
              {preferences.workPreference?.length ? `Showing ${preferences.workPreference.join(', ')} roles` : 'Showing all roles'}
              {preferences.jobType?.length ? ` · ${preferences.jobType.join(', ')}` : ''}.
            </Text>
          </Box>
          <IconButton variant="soft" radius="full" onClick={() => navigate('/jobs/preferences')} aria-label="Edit preferences" style={{ flexShrink: 0 }}>
            <Pencil1Icon />
          </IconButton>
        </Flex>

        {filteredList.length === 0 ? (
          <Flex direction="column" align="center" justify="center" gap="2" py="8" px="5">
            <Text size="2" color="gray" align="center">
              {trimmedQuery
                ? `No jobs match "${query.trim()}".`
                : tab === 'Saved'
                  ? 'Jobs you save will show up here.'
                  : tab === 'Applied'
                    ? 'Jobs you apply to will show up here.'
                    : 'No jobs to show.'}
            </Text>
          </Flex>
        ) : (
          <Flex direction="column" px="5">
            {filteredList.map((job) => (
              <JobCard
                key={job.id}
                job={job}
                saved={savedIds.includes(job.id)}
                onToggleSave={() => toggleSave(job.id)}
                onOpen={() => navigate(`/jobs/${job.id}`)}
              />
            ))}
          </Flex>
        )}

        {tab === 'Discover' && (
          <Flex align="center" justify="center" gap="2" px="5" pt="2">
            <Text size="2" color="gray">Hiring?</Text>
            <Text size="2" color="accent" weight="medium" className="tap-target" onClick={() => navigate('/company/new')}>
              Post a job
            </Text>
          </Flex>
        )}
      </Flex>
    </PhoneShell>
  )
}
