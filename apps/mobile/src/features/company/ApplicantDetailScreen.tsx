import { Pressable, ScrollView } from 'react-native'
import { router } from 'expo-router'
import { Box, Text, IconButton, Button, Badge, Tag, Avatar } from '../../ui'
import { QueryBoundary } from '../../components/QueryBoundary'
import { useApplication, useApplicationActions } from '../../services/recruiting.hooks'
import { APPLICATION_ACTIONS, statusMeta, interviewTimeLabel } from '../../services/recruiting'
import { mapEvidence } from '../../services/evidence'
import EvidencePackage from '../evidence/EvidencePackage'

function dateRange(a?: string, b?: string, current?: boolean) {
  const f = (d?: string) => (d ? new Date(d).toLocaleDateString(undefined, { month: 'short', year: 'numeric' }) : '')
  return [f(a), current ? 'Present' : f(b)].filter(Boolean).join(' – ')
}

function Body({ companyId, jobId, applicationId }: { companyId: string; jobId: string; applicationId: string }) {
  const { data } = useApplication(applicationId) as { data: any }
  const { setStatus } = useApplicationActions(applicationId, { companyId, jobId })
  const p = data.profile ?? {}
  const sm = statusMeta(data.status)

  return (
    <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 48, gap: 20 }}>
      <Box flexDirection="row" alignItems="center" gap={3}>
        <Avatar name={p.name} size="lg" />
        <Box flex={1} style={{ minWidth: 0 }}>
          <Text variant="heading" numberOfLines={1}>{p.name || 'Candidate'}</Text>
          <Text variant="body" color="textMuted" numberOfLines={1}>{p.headline || ''}</Text>
          {p.location ? <Text variant="caption" color="textMuted">{p.location}</Text> : null}
        </Box>
      </Box>

      <Box flexDirection="row" alignItems="center" gap={2} flexWrap="wrap">
        <Badge color={sm.color as any}>{sm.label}</Badge>
        <Text variant="caption" color="textMuted">Applied {new Date(data.appliedAt).toLocaleDateString()}</Text>
        <Text variant="caption" color="textMuted">· {data.job?.roleTitle}</Text>
      </Box>

      <Box flexDirection="row" flexWrap="wrap" gap={2}>
        {APPLICATION_ACTIONS.map((act: any) => (
          <Button
            key={act.to}
            size={2}
            variant="soft"
            color={act.color as any}
            disabled={setStatus.isPending || data.status === act.to}
            onPress={() => setStatus.mutate(act.to)}
          >
            {act.label}
          </Button>
        ))}
      </Box>

      <Button size={3} onPress={() => router.push(`/company/${companyId}/dashboard/jobs/${jobId}/interviews/schedule/${applicationId}` as any)}>
        Schedule interview
      </Button>

      {(data.interviews ?? []).length > 0 ? (
        <Box gap={2}>
          <Text variant="title">Interviews</Text>
          <Box gap={2}>
            {data.interviews.map((iv: any) => (
              <Box key={iv.id} flexDirection="row" alignItems="center" justifyContent="space-between" paddingVertical={2} borderBottomWidth={1} style={{ borderColor: 'rgba(0,0,0,0.06)' }}>
                <Text variant="body">{interviewTimeLabel(iv.scheduledAt)} · {iv.mode}</Text>
                <Badge color={iv.status === 'cancelled' ? 'error' : iv.status === 'completed' ? 'success' : 'accent'}>{iv.status}</Badge>
              </Box>
            ))}
          </Box>
        </Box>
      ) : null}

      <EvidencePackage evidence={mapEvidence(data.evidence)} />

      <Text variant="caption" color="textMuted">
        From the candidate&apos;s live profile: self-reported and not verified, unlike the evidence above.
      </Text>

      {p.about ? (
        <Box gap={2}>
          <Text variant="title">About</Text>
          <Text variant="body" color="textMuted">{p.about}</Text>
        </Box>
      ) : null}

      {(p.skills ?? []).length > 0 ? (
        <Box gap={2}>
          <Text variant="title">Skills</Text>
          <Box flexDirection="row" flexWrap="wrap" gap={2}>
            {p.skills.map((s: string) => <Tag key={s} selected={false}>{s}</Tag>)}
          </Box>
        </Box>
      ) : null}

      {(p.experiences ?? []).length > 0 ? (
        <Box gap={2}>
          <Text variant="title">Experience</Text>
          <Box gap={3}>
            {p.experiences.map((e: any, i: number) => (
              <Box key={i}>
                <Text variant="bodyStrong">{e.jobTitle}</Text>
                <Text variant="caption" color="textMuted">{[e.company, dateRange(e.startDate, e.endDate, e.isCurrent)].filter(Boolean).join(' · ')}</Text>
              </Box>
            ))}
          </Box>
        </Box>
      ) : null}

      {(p.educations ?? []).length > 0 ? (
        <Box gap={2}>
          <Text variant="title">Education</Text>
          <Box gap={3}>
            {p.educations.map((e: any, i: number) => (
              <Box key={i}>
                <Text variant="bodyStrong">{e.institution}</Text>
                <Text variant="caption" color="textMuted">{[e.degree, e.course, dateRange(e.startDate, e.endDate)].filter(Boolean).join(' · ')}</Text>
              </Box>
            ))}
          </Box>
        </Box>
      ) : null}

      {(p.portfolios ?? []).length > 0 ? (
        <Box gap={2}>
          <Text variant="title">Work</Text>
          <Box gap={2}>
            {p.portfolios.map((w: any) => (
              <Pressable key={w.postId} onPress={() => router.push(`/work/${w.postId}` as any)}>
                <Text variant="body" color="accentText">{w.title || 'Untitled work'}</Text>
              </Pressable>
            ))}
          </Box>
        </Box>
      ) : null}
    </ScrollView>
  )
}

// Port of apps/web/src/features/company/ApplicantDetailScreen.jsx.
export default function ApplicantDetailScreen({ companyId, jobId, applicationId }: { companyId: string; jobId: string; applicationId: string }) {
  return (
    <Box flex={1} backgroundColor="bg">
      <Box flexDirection="row" alignItems="center" gap={3} paddingHorizontal={5} paddingVertical={3}>
        <IconButton name="arrowLeft" accessibilityLabel="Back" variant="ghost" color="neutral" onPress={() => router.back()} />
        <Text variant="heading">Applicant</Text>
      </Box>
      <QueryBoundary
        key={applicationId}
        fallback={(err, retry) => (
          <Box flex={1} alignItems="center" justifyContent="center" gap={3} paddingHorizontal={6}>
            <Text variant="body" color="textMuted">{(err as any)?.message || 'Application not found.'}</Text>
            <Button variant="soft" color="neutral" onPress={retry}>Retry</Button>
          </Box>
        )}
      >
        <Body companyId={companyId} jobId={jobId} applicationId={applicationId} />
      </QueryBoundary>
    </Box>
  )
}
