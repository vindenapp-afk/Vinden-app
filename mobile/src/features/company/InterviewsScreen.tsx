import { useState } from 'react'
import { Pressable, ScrollView } from 'react-native'
import { router } from 'expo-router'
import { Box, Text, IconButton, Badge, Button, Tag } from '@hatch/ui'
import { QueryBoundary } from '../../components/QueryBoundary'
import { useCompanyInterviews } from '../../services/recruiting.hooks'
import { INTERVIEW_TABS, interviewTimeLabel } from '../../services/recruiting'

function List({ companyId, jobId, tab }: { companyId: string; jobId: string; tab: string }) {
  const { data, hasNextPage, fetchNextPage, isFetchingNextPage } = useCompanyInterviews(companyId, tab) as { data: any; hasNextPage: boolean; fetchNextPage: () => void; isFetchingNextPage: boolean }
  const rows = jobId ? data.interviews.filter((iv: any) => !iv.jobId || iv.jobId === jobId) : data.interviews

  if (rows.length === 0) {
    return <Text variant="body" color="textMuted" style={{ textAlign: 'center', paddingVertical: 32 }}>No {tab} interviews.</Text>
  }

  return (
    <Box paddingHorizontal={5}>
      {rows.map((iv: any) => (
        <Pressable
          key={iv.interviewId}
          disabled={!iv.applicationId}
          onPress={() => iv.applicationId && router.push(`/company/${companyId}/dashboard/jobs/${jobId}/applicants/${iv.applicationId}` as any)}
        >
          <Box flexDirection="row" alignItems="center" justifyContent="space-between" paddingVertical={3} borderBottomWidth={1} style={{ borderColor: 'rgba(0,0,0,0.06)' }}>
            <Box flex={1} style={{ minWidth: 0 }}>
              <Text variant="bodyStrong" numberOfLines={1}>{iv.candidate?.name || 'Candidate'}</Text>
              <Text variant="caption" color="textMuted" numberOfLines={1}>{iv.roleTitle} · {interviewTimeLabel(iv.scheduledAt)}</Text>
            </Box>
            <Badge color={iv.mode === 'in_person' ? 'neutral' : 'accent'}>{iv.mode}</Badge>
          </Box>
        </Pressable>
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

// Port of frontend/src/features/company/InterviewsScreen.jsx.
export default function InterviewsScreen({ companyId, jobId }: { companyId: string; jobId: string }) {
  const [tab, setTab] = useState('upcoming')

  return (
    <Box flex={1} backgroundColor="bg">
      <Box flexDirection="row" alignItems="center" gap={3} paddingHorizontal={5} paddingVertical={3}>
        <IconButton name="arrowLeft" accessibilityLabel="Back" variant="ghost" color="neutral" onPress={() => router.back()} />
        <Text variant="heading">Interviews</Text>
      </Box>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 20, gap: 8, marginBottom: 8 }}>
        {INTERVIEW_TABS.map((t: any) => (
          <Tag key={t.key} selected={tab === t.key} onPress={() => setTab(t.key)}>{t.label}</Tag>
        ))}
      </ScrollView>

      <QueryBoundary key={tab}>
        <List companyId={companyId} jobId={jobId} tab={tab} />
      </QueryBoundary>
    </Box>
  )
}
