import { Alert, Pressable, ScrollView } from 'react-native'
import { router } from 'expo-router'
import { useState } from 'react'
import { Box, Text, IconButton, Button, Badge, Tag } from '@hatch/ui'
import { QueryBoundary } from '../../components/QueryBoundary'
import { useJobPanel, useJobPanelActions } from '../../services/recruiting.hooks'
import { PANEL_TABS, PANEL_WINDOWS, jobStatusMeta, postedLabel } from '../../services/recruiting'

function PanelJobCard({ companyId, job, actions }: { companyId: string; job: any; actions: ReturnType<typeof useJobPanelActions> }) {
  const meta = jobStatusMeta(job.status, job.urgency)

  const openActions = () => {
    const options: { text: string; style?: 'destructive' | 'cancel'; onPress?: () => void }[] = []
    if (job.status !== 'active') options.push({ text: 'Set active', onPress: () => actions.setStatus.mutate({ jobId: job.jobId, to: 'active' }) })
    if (job.status === 'active') options.push({ text: 'Pause hiring', onPress: () => actions.setStatus.mutate({ jobId: job.jobId, to: 'paused' }) })
    if (job.status !== 'closed') options.push({ text: 'Close', onPress: () => actions.setStatus.mutate({ jobId: job.jobId, to: 'closed' }) })
    options.push({ text: 'Delete', style: 'destructive', onPress: () => actions.remove.mutate(job.jobId) })
    options.push({ text: 'Cancel', style: 'cancel' })
    Alert.alert(job.roleTitle, undefined, options)
  }

  return (
    <Box gap={2} paddingVertical={4} borderBottomWidth={1} style={{ borderColor: 'rgba(0,0,0,0.08)' }}>
      <Box flexDirection="row" alignItems="center" justifyContent="space-between">
        <Pressable style={{ flex: 1 }} onPress={() => router.push(`/company/${companyId}/dashboard/jobs/${job.jobId}` as any)}>
          <Text variant="title">{job.roleTitle}</Text>
        </Pressable>
        <IconButton name="more" accessibilityLabel="Job actions" variant="ghost" color="neutral" onPress={openActions} />
      </Box>
      <Box flexDirection="row" alignItems="center" gap={2}>
        <Badge color={meta.color as any}>{meta.label}</Badge>
        <Text variant="caption" color="textMuted">{postedLabel(job.postedAt, job.createdAt)}</Text>
      </Box>
      <Box flexDirection="row" alignItems="center" justifyContent="space-between">
        <Text variant="body" color="textMuted">{job.applicantCount} applicant{job.applicantCount === 1 ? '' : 's'}</Text>
        <Button size={1} variant="soft" color="neutral" onPress={() => router.push(`/company/${companyId}/dashboard/jobs/${job.jobId}/applicants` as any)}>
          View applicants
        </Button>
      </Box>
    </Box>
  )
}

function PanelList({ companyId, tab, window }: { companyId: string; tab: string; window: string }) {
  const { data, hasNextPage, fetchNextPage, isFetchingNextPage } = useJobPanel(companyId, tab, window)
  const actions = useJobPanelActions(companyId)

  if (data.jobs.length === 0) {
    return (
      <Box alignItems="center" paddingVertical={9} paddingHorizontal={5} gap={3}>
        <Text variant="body" color="textMuted" style={{ textAlign: 'center' }}>No jobs in this view.</Text>
        <Button size={2} onPress={() => router.push(`/company/${companyId}/dashboard/new-job` as any)}>Post a job</Button>
      </Box>
    )
  }
  return (
    <Box paddingHorizontal={5}>
      {data.jobs.map((job: any) => <PanelJobCard key={job.jobId} companyId={companyId} job={job} actions={actions} />)}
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

function DashboardBody({ companyId }: { companyId: string }) {
  const [tab, setTab] = useState('all')
  const [window, setWindow] = useState('all')

  return (
    <Box gap={2}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 20, gap: 8 }}>
        {PANEL_TABS.map((t) => <Tag key={t.key} selected={tab === t.key} onPress={() => setTab(t.key)}>{t.label}</Tag>)}
      </ScrollView>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 20, gap: 8 }}>
        {PANEL_WINDOWS.map((w) => <Tag key={w.key} selected={window === w.key} onPress={() => setWindow(w.key)}>{w.label}</Tag>)}
      </ScrollView>
      <QueryBoundary key={`${tab}-${window}`}>
        <PanelList companyId={companyId} tab={tab} window={window} />
      </QueryBoundary>
    </Box>
  )
}

// Port of frontend/src/features/company/JobDashboardScreen.jsx.
export default function JobDashboardScreen({ companyId }: { companyId: string }) {
  return (
    <ScrollView contentContainerStyle={{ paddingBottom: 48 }}>
      <Box flexDirection="row" alignItems="center" justifyContent="space-between" paddingHorizontal={5} paddingVertical={3}>
        <Box flexDirection="row" alignItems="center" gap={3}>
          <IconButton name="arrowLeft" accessibilityLabel="Back" variant="ghost" color="neutral" onPress={() => router.back()} />
          <Text variant="heading">Job Dashboard</Text>
        </Box>
        <Button size={2} onPress={() => router.push(`/company/${companyId}/dashboard/new-job` as any)}>+ New</Button>
      </Box>
      <QueryBoundary
        fallback={(err, retry) => (
          <Box flex={1} alignItems="center" justifyContent="center" gap={3} paddingHorizontal={6}>
            <Text variant="body" color="textMuted">{(err as any)?.message || 'You don’t have recruiter access to this company.'}</Text>
            <Button variant="soft" color="neutral" onPress={retry}>Retry</Button>
          </Box>
        )}
      >
        <DashboardBody companyId={companyId} />
      </QueryBoundary>
    </ScrollView>
  )
}
