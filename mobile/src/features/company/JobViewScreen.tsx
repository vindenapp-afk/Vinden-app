import { Pressable, ScrollView } from 'react-native'
import { router } from 'expo-router'
import { useTheme } from '@shopify/restyle'
import { Box, Text, IconButton, Button, Badge, Avatar } from '@hatch/ui'
import type { Theme } from '@hatch/ui'
import { QueryBoundary } from '../../components/QueryBoundary'
import { useJobSummary } from '../../services/recruiting.hooks'
import { summaryStats, statusMeta, jobStatusMeta, postedLabel } from '../../services/recruiting'

function StatTile({ label, value, color }: { label: string; value: number; color: string }) {
  const theme = useTheme<Theme>()
  const key = (color in theme.controlColors ? color : 'neutral') as keyof typeof theme.controlColors
  const c = theme.controlColors[key].soft
  return (
    <Box flex={1} borderRadius={3} paddingHorizontal={4} paddingVertical={3} style={{ backgroundColor: c.bg }}>
      <Text variant="heading" style={{ color: c.fg }}>{value}</Text>
      <Text variant="caption" color="textMuted">{label}</Text>
    </Box>
  )
}

function JobViewBody({ companyId, jobId }: { companyId: string; jobId: string }) {
  const { data } = useJobSummary(companyId, jobId) as { data: any }
  const job = data.job
  const meta = jobStatusMeta(job.status, job.urgency)
  const stats = summaryStats(data.counts)
  const preview = (data.applicants ?? []).slice(0, 5)

  return (
    <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 48, gap: 20 }}>
      <Box gap={1}>
        <Text variant="heading">{job.roleTitle}</Text>
        <Box flexDirection="row" alignItems="center" gap={2}>
          <Badge color={meta.color as any}>{meta.label}</Badge>
          <Text variant="caption" color="textMuted">{postedLabel(job.postedAt, job.createdAt)}</Text>
        </Box>
      </Box>

      <Box flexDirection="row" gap={3}>
        <StatTile {...stats[0]} />
        <StatTile {...stats[1]} />
      </Box>
      <Box flexDirection="row" gap={3}>
        <StatTile {...stats[2]} />
        <StatTile {...stats[3]} />
      </Box>

      <Box gap={2}>
        <Box flexDirection="row" alignItems="center" justifyContent="space-between">
          <Text variant="title">Applicants</Text>
          <Pressable onPress={() => router.push(`/company/${companyId}/dashboard/jobs/${jobId}/applicants` as any)}>
            <Text variant="body" color="accentText">View all</Text>
          </Pressable>
        </Box>
        {preview.length === 0 ? (
          <Text variant="body" color="textMuted">No applicants yet.</Text>
        ) : (
          <Box>
            {preview.map((a: any) => {
              const sm = statusMeta(a.status)
              return (
                <Pressable key={a.applicationId} onPress={() => router.push(`/company/${companyId}/dashboard/jobs/${jobId}/applicants/${a.applicationId}` as any)}>
                  <Box flexDirection="row" alignItems="center" justifyContent="space-between" paddingVertical={3} borderBottomWidth={1} style={{ borderColor: 'rgba(0,0,0,0.06)' }}>
                    <Box flexDirection="row" alignItems="center" gap={3} flex={1} style={{ minWidth: 0 }}>
                      <Avatar name={a.applicant?.name} size="sm" />
                      <Box flex={1} style={{ minWidth: 0 }}>
                        <Text variant="bodyStrong" numberOfLines={1}>{a.applicant?.name || 'Candidate'}</Text>
                        <Text variant="caption" color="textMuted" numberOfLines={1}>{a.applicant?.currentRole || a.applicant?.headline || ''}</Text>
                      </Box>
                    </Box>
                    <Badge color={sm.color as any}>{sm.label}</Badge>
                  </Box>
                </Pressable>
              )
            })}
          </Box>
        )}
      </Box>

      <Button size={3} onPress={() => router.push(`/company/${companyId}/dashboard/jobs/${jobId}/interviews` as any)}>
        View interviews
      </Button>
    </ScrollView>
  )
}

// Port of frontend/src/features/company/JobViewScreen.jsx.
export default function JobViewScreen({ companyId, jobId }: { companyId: string; jobId: string }) {
  return (
    <Box flex={1} backgroundColor="bg">
      <Box flexDirection="row" alignItems="center" gap={3} paddingHorizontal={5} paddingVertical={3}>
        <IconButton name="arrowLeft" accessibilityLabel="Back" variant="ghost" color="neutral" onPress={() => router.back()} />
        <Text variant="heading">Job View</Text>
      </Box>
      <QueryBoundary
        key={jobId}
        fallback={(err, retry) => (
          <Box flex={1} alignItems="center" justifyContent="center" gap={3} paddingHorizontal={6}>
            <Text variant="body" color="textMuted">{(err as any)?.message || 'Job not found.'}</Text>
            <Button variant="soft" color="neutral" onPress={retry}>Retry</Button>
          </Box>
        )}
      >
        <JobViewBody companyId={companyId} jobId={jobId} />
      </QueryBoundary>
    </Box>
  )
}
