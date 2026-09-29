import { useMemo, useState } from 'react'
import { Pressable } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { router } from 'expo-router'
import { Box, Text, IconButton, TextField, Button, Icon } from '@hatch/ui'
import { QueryBoundary } from '../../components/QueryBoundary'
import { useJobFeed, useSavedJobs, useAppliedJobs, useJobPreferences, useToggleSaveJob } from '../../services/jobs.hooks'
import { EMPLOYMENT_LABELS, WORK_MODE_LABELS } from '../../services/jobs'

const TABS = ['Discover', 'Saved', 'Applied'] as const
type Tab = (typeof TABS)[number]

function JobRow({ job, saved, onToggleSave }: { job: any; saved: boolean; onToggleSave: () => void }) {
  return (
    <Pressable onPress={() => router.push(`/jobs/${job.id}`)}>
      <Box flexDirection="row" alignItems="center" gap={3} paddingVertical={3} borderBottomWidth={1} style={{ borderColor: 'rgba(0,0,0,0.06)' }}>
        <Box width={48} height={48} borderRadius={3} style={{ backgroundColor: job.company.logoColor }} />
        <Box flex={1}>
          <Text variant="bodyStrong" numberOfLines={1}>{job.title}</Text>
          <Text variant="caption" color="textMuted" numberOfLines={1}>{job.company.name} · {job.location}</Text>
          <Text variant="caption" color="textMuted">{job.employmentLabel} · {job.salary}</Text>
        </Box>
        <Pressable onPress={onToggleSave} hitSlop={8}>
          <Icon name="bookmark" size="md" color={saved ? 'accent' : 'textMuted'} />
        </Pressable>
      </Box>
    </Pressable>
  )
}

function JobListTab({ tab, query }: { tab: Tab; query: string }) {
  const feed = tab === 'Discover' ? useJobFeed : tab === 'Saved' ? useSavedJobs : useAppliedJobs
  const { data, hasNextPage, fetchNextPage, isFetchingNextPage } = feed()
  const toggleSave = useToggleSaveJob()

  const trimmed = query.trim().toLowerCase()
  const list = trimmed
    ? data.jobs.filter((j: any) => j.title.toLowerCase().includes(trimmed) || j.company.name.toLowerCase().includes(trimmed))
    : data.jobs

  if (list.length === 0) {
    return (
      <Box alignItems="center" paddingVertical={9} paddingHorizontal={5}>
        <Text variant="body" color="textMuted" style={{ textAlign: 'center' }}>
          {trimmed
            ? `No jobs match "${query.trim()}".`
            : tab === 'Saved'
              ? 'Jobs you save will show up here.'
              : tab === 'Applied'
                ? 'Jobs you apply to will show up here.'
                : 'No jobs to show yet — try broadening your preferences.'}
        </Text>
      </Box>
    )
  }

  return (
    <Box paddingHorizontal={5}>
      {list.map((job: any) => (
        <JobRow key={job.id} job={job} saved={job.isSaved} onToggleSave={() => toggleSave.mutate({ id: job.id })} />
      ))}
      {hasNextPage ? (
        <Box alignItems="center" paddingVertical={4}>
          <Button size={2} variant="soft" color="neutral" disabled={isFetchingNextPage} onPress={() => fetchNextPage()}>
            {isFetchingNextPage ? 'Loading…' : 'Load more'}
          </Button>
        </Box>
      ) : null}
    </Box>
  )
}

function JobsView() {
  const insets = useSafeAreaInsets()
  const [tab, setTab] = useState<Tab>('Discover')
  const [searchOpen, setSearchOpen] = useState(false)
  const [query, setQuery] = useState('')
  const { data: prefs } = useJobPreferences()

  if (!prefs.preferencesSet) {
    return (
      <Box paddingHorizontal={5} gap={5} alignItems="center" style={{ paddingTop: insets.top + 32 }}>
        <Box width={120} height={120} borderRadius="full" alignItems="center" justifyContent="center" backgroundColor="accentSubtle">
          <Icon name="upload" size="lg" color="accent" />
        </Box>
        <Box alignItems="center" gap={2}>
          <Text variant="heading" style={{ textAlign: 'center' }}>Your next role is out there</Text>
          <Text variant="body" color="textMuted" style={{ textAlign: 'center' }}>
            Tell us the role, work mode and job types you want and we&apos;ll rank jobs that actually fit.
          </Text>
        </Box>
        <Button size={4} onPress={() => router.push('/jobs/preferences')}>Set job preferences</Button>
      </Box>
    )
  }

  const p = prefs.preferences
  const modeLine = (p.workModes ?? []).map((m: string) => WORK_MODE_LABELS[m] ?? m).join(', ')
  const typeLine = (p.jobTypes ?? []).map((t: string) => EMPLOYMENT_LABELS[t] ?? t).join(', ')

  return (
    <Box gap={3} style={{ paddingTop: insets.top + 8 }}>
      <Box flexDirection="row" alignItems="center" justifyContent="space-between" paddingHorizontal={5}>
        <Box flexDirection="row" gap={4}>
          {TABS.map((t) => (
            <Pressable key={t} onPress={() => setTab(t)}>
              <Text variant="bodyStrong" color={tab === t ? 'accentText' : 'textMuted'}>{t}</Text>
            </Pressable>
          ))}
        </Box>
        <IconButton name={searchOpen ? 'close' : 'search'} accessibilityLabel="Search" variant="ghost" color="neutral" onPress={() => setSearchOpen((s) => !s)} />
      </Box>

      {searchOpen ? (
        <Box paddingHorizontal={5}>
          <TextField size={2} placeholder="Search jobs or companies" value={query} onChangeText={setQuery} />
        </Box>
      ) : null}

      <Box flexDirection="row" alignItems="center" justifyContent="space-between" paddingHorizontal={5} gap={3}>
        <Box flex={1}>
          <Text variant="heading">{p.role}</Text>
          <Text variant="body" color="textMuted">{modeLine || 'Any work mode'}{typeLine ? ` · ${typeLine}` : ''}</Text>
        </Box>
        <IconButton name="edit" accessibilityLabel="Edit preferences" variant="soft" color="neutral" onPress={() => router.push('/jobs/preferences')} />
      </Box>

      <QueryBoundary key={tab}>
        <JobListTab tab={tab} query={query} />
      </QueryBoundary>
    </Box>
  )
}

// Port of frontend/src/features/jobs/JobsScreen.jsx — drops the "Post a job"
// link (company/recruiting is M6 scope).
export default function JobsScreen() {
  return (
    <Box flex={1} backgroundColor="bg">
      <QueryBoundary>
        <JobsView />
      </QueryBoundary>
    </Box>
  )
}
