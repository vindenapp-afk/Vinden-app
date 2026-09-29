import { useState } from 'react'
import { Alert, Pressable, ScrollView } from 'react-native'
import { router } from 'expo-router'
import { Box, Text, IconButton, Button, Tag, Badge, Icon } from '@hatch/ui'
import { QueryBoundary, DefaultErrorState } from '../../components/QueryBoundary'
import { useJob, useJobActions } from '../../services/jobs.hooks'
import { isResumeRequired } from '../../services/jobs'

function JobView({ id }: { id: string }) {
  const { data: job } = useJob(id)
  const { toggleSave, apply, report } = useJobActions(id)
  const [notice, setNotice] = useState('')

  const doApply = () => {
    apply.mutate(undefined, {
      onError: (err: any) =>
        setNotice(isResumeRequired(err) ? 'Add a résumé to your job preferences before applying.' : err?.message || 'Could not submit your application.'),
      onSuccess: () => setNotice(''),
    })
  }

  const confirmReport = () => {
    Alert.alert('Report Job', 'Report this listing for review?', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Report', style: 'destructive', onPress: () => report.mutate('Other') },
    ])
  }

  return (
    <ScrollView contentContainerStyle={{ paddingBottom: 32 }}>
      <Box flexDirection="row" alignItems="center" justifyContent="space-between" paddingHorizontal={5} paddingVertical={3}>
        <IconButton name="arrowLeft" accessibilityLabel="Back" variant="ghost" color="neutral" onPress={() => router.back()} />
        <Text variant="bodyStrong" numberOfLines={1} style={{ flex: 1, textAlign: 'center' }}>{job.title}</Text>
        <IconButton name="bookmark" accessibilityLabel={job.isSaved ? 'Unsave' : 'Save'} variant="ghost" color={job.isSaved ? 'accent' : 'neutral'} onPress={() => toggleSave.mutate()} />
      </Box>

      <Box paddingHorizontal={5} gap={5}>
        <Pressable disabled={!job.company.id} onPress={() => job.company.id && router.push(`/company/${job.company.id}` as any)} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <Box width={64} height={64} borderRadius={3} style={{ backgroundColor: job.company.logoColor }} />
          <Box flex={1}>
            <Text variant="heading">{job.company.name}</Text>
          </Box>
        </Pressable>

        <Box gap={2}>
          <Text variant="heading">{job.title}</Text>
          <Text variant="body" color="textMuted">{job.employmentLabel} • {job.workMode} • {job.salary}</Text>
          <Text variant="label" color="accentText">{job.statusLabel}</Text>
          <Text variant="caption" color="textMuted">{job.postedLabel}</Text>
        </Box>

        <Box borderWidth={1} borderRadius={3} padding={4} style={{ borderColor: 'rgba(0,0,0,0.1)' }} gap={3}>
          {[['Location', job.location], ['Work Mode', job.workMode]].map(([label, value]) => (
            <Box key={label} flexDirection="row" justifyContent="space-between">
              <Text variant="body" color="textMuted">{label}</Text>
              <Text variant="bodyStrong">{value}</Text>
            </Box>
          ))}
        </Box>

        {job.skills.length > 0 ? (
          <Box gap={2}>
            <Text variant="title">Skills</Text>
            <Box flexDirection="row" flexWrap="wrap" gap={2}>
              {job.skills.map((s: string) => <Tag key={s} selected={job.matchedSkills.includes(s.toLowerCase())}>{s}</Tag>)}
            </Box>
          </Box>
        ) : null}

        {job.hiringContact ? (
          <Box gap={2}>
            <Text variant="title">Hiring Contact</Text>
            <Box flexDirection="row" alignItems="center" justifyContent="space-between">
              <Box flexDirection="row" alignItems="center" gap={2} flex={1}>
                <Box width={40} height={40} borderRadius="full" backgroundColor="surfaceHover" />
                <Box flex={1}>
                  <Text variant="bodyStrong">{job.hiringContact.name}</Text>
                  {job.hiringContact.role ? <Text variant="caption" color="textMuted">{job.hiringContact.role}</Text> : null}
                </Box>
              </Box>
              <IconButton name="more" accessibilityLabel="More" variant="ghost" color="neutral" onPress={confirmReport} />
            </Box>
          </Box>
        ) : (
          <Box alignItems="flex-end">
            <IconButton name="more" accessibilityLabel="More" variant="ghost" color="neutral" onPress={confirmReport} />
          </Box>
        )}

        {job.description ? (
          <Box gap={2}>
            <Text variant="title">About the job</Text>
            <Text variant="body" color="textMuted">{job.description}</Text>
          </Box>
        ) : null}

        {notice ? (
          <Box borderWidth={1} borderRadius={3} padding={3} style={{ borderColor: '#ffc53d', backgroundColor: '#fff7c2' }}>
            <Text variant="caption">{notice}</Text>
          </Box>
        ) : null}

        <Box flexDirection="row" alignItems="center" gap={3} marginTop={2}>
          <Box flex={1}>
            <Button size={4} variant="soft" color="neutral" disabled={toggleSave.isPending} onPress={() => toggleSave.mutate()}>
              {job.isSaved ? 'Saved' : 'Save'}
            </Button>
          </Box>
          <Box flex={1}>
            {job.hasApplied ? (
              <Badge color="success">Applied</Badge>
            ) : (
              <Button size={4} disabled={apply.isPending} onPress={doApply}>
                {apply.isPending ? 'Applying…' : 'Apply'}
              </Button>
            )}
          </Box>
        </Box>
      </Box>
    </ScrollView>
  )
}

// Port of frontend/src/features/jobs/JobDetailScreen.jsx — "Message hiring
// contact" is dropped (M7 scope); report uses a plain Alert with a generic
// reason instead of ReasonSheet.
export default function JobDetailScreen({ id }: { id: string }) {
  return (
    <Box flex={1} backgroundColor="bg">
      <QueryBoundary
        key={id}
        fallback={(err, retry) => (
          <Box flex={1} alignItems="center" justifyContent="center" gap={3}>
            <DefaultErrorState error={err} onRetry={retry} />
          </Box>
        )}
      >
        <JobView id={id} />
      </QueryBoundary>
    </Box>
  )
}
