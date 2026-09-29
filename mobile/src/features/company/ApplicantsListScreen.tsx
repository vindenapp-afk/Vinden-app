import { useMemo, useState } from 'react'
import { Pressable, ScrollView } from 'react-native'
import { router } from 'expo-router'
import { Box, Text, IconButton, TextField, Badge, Button, Tag, Avatar, Icon } from '@hatch/ui'
import { QueryBoundary } from '../../components/QueryBoundary'
import { useApplicants } from '../../services/recruiting.hooks'
import { APPLICANT_TABS, statusMeta } from '../../services/recruiting'

function List({ companyId, jobId, status, query }: { companyId: string; jobId: string; status: string; query: string }) {
  const { data, hasNextPage, fetchNextPage, isFetchingNextPage } = useApplicants(companyId, jobId, status) as { data: any; hasNextPage: boolean; fetchNextPage: () => void; isFetchingNextPage: boolean }
  const rows = useMemo(() => {
    const q = query.trim().toLowerCase()
    return q ? data.applicants.filter((a: any) => (a.applicant?.name || '').toLowerCase().includes(q)) : data.applicants
  }, [data.applicants, query])

  if (rows.length === 0) {
    return <Text variant="body" color="textMuted" style={{ textAlign: 'center', paddingVertical: 32 }}>No applicants in this view.</Text>
  }

  return (
    <Box paddingHorizontal={5}>
      {rows.map((a: any) => {
        const sm = statusMeta(a.status)
        return (
          <Pressable key={a.applicationId} onPress={() => router.push(`/company/${companyId}/dashboard/jobs/${jobId}/applicants/${a.applicationId}` as any)}>
            <Box flexDirection="row" alignItems="center" justifyContent="space-between" paddingVertical={3} borderBottomWidth={1} style={{ borderColor: 'rgba(0,0,0,0.06)' }}>
              <Box flexDirection="row" alignItems="center" gap={3} flex={1} style={{ minWidth: 0 }}>
                <Avatar name={a.applicant?.name} size="md" />
                <Box flex={1} style={{ minWidth: 0 }}>
                  <Text variant="bodyStrong" numberOfLines={1}>{a.applicant?.name || 'Candidate'}</Text>
                  <Text variant="caption" color="textMuted" numberOfLines={1}>{a.applicant?.currentRole || a.applicant?.headline || ''}</Text>
                </Box>
              </Box>
              <Box flexDirection="row" alignItems="center" gap={2}>
                <Badge color={sm.color as any}>{sm.label}</Badge>
                <Icon name="chevronRight" size="sm" color="textMuted" />
              </Box>
            </Box>
          </Pressable>
        )
      })}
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

// Port of frontend/src/features/company/ApplicantsListScreen.jsx.
export default function ApplicantsListScreen({ companyId, jobId }: { companyId: string; jobId: string }) {
  const [status, setStatus] = useState('all')
  const [query, setQuery] = useState('')

  return (
    <Box flex={1} backgroundColor="bg">
      <Box flexDirection="row" alignItems="center" gap={3} paddingHorizontal={5} paddingVertical={3}>
        <IconButton name="arrowLeft" accessibilityLabel="Back" variant="ghost" color="neutral" onPress={() => router.back()} />
        <Text variant="heading">Applicants</Text>
      </Box>

      <Box paddingHorizontal={5} paddingBottom={3}>
        <TextField size={2} value={query} onChangeText={setQuery} placeholder="Search applicants" accessibilityLabel="Search applicants" />
      </Box>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 20, gap: 8, marginBottom: 8 }}>
        {APPLICANT_TABS.map((t: any) => (
          <Tag key={t.key} selected={status === t.key} onPress={() => setStatus(t.key)}>{t.label}</Tag>
        ))}
      </ScrollView>

      <QueryBoundary key={`${jobId}-${status}`}>
        <List companyId={companyId} jobId={jobId} status={status} query={query} />
      </QueryBoundary>
    </Box>
  )
}
