import { Image, Linking, Pressable, ScrollView } from 'react-native'
import { router } from 'expo-router'
import { Box, Text, IconButton, Button, Tag, Badge, Icon } from '@hatch/ui'
import { QueryBoundary, DefaultErrorState } from '../../components/QueryBoundary'
import { useAuth } from '../../state/AuthProvider'
import { useWork, useWorkVouches, useWorkActions } from '../../services/works.hooks'
import { useVerification, useRequestVerification } from '../../services/verification.hooks'
import { verificationStateLabel, isVerificationBusy } from '../../services/verification'

function formatWorkCount(n: number) {
  const v = Number(n) || 0
  if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`
  if (v >= 1_000) return `${(v / 1_000).toFixed(1).replace(/\.0$/, '')}K`
  return String(v)
}

function VouchList({ id }: { id: string }) {
  const { data } = useWorkVouches(id)
  if (data.vouches.length === 0) {
    return <Text variant="body" color="textMuted">No vouches yet — be the first to back a skill.</Text>
  }
  return (
    <Box gap={3}>
      {data.vouches.map((v: any, i: number) => {
        const name = [v.voucher?.firstName, v.voucher?.lastName].filter(Boolean).join(' ').trim() || v.voucher?.username || 'Someone'
        return (
          <Box key={v.id ?? i} flexDirection="row" alignItems="flex-start" gap={2}>
            <Box width={28} height={28} borderRadius="full" backgroundColor="surfaceHover" />
            <Box flex={1}>
              <Text variant="bodyStrong">{name}</Text>
              {v.skill ? <Text variant="caption" color="textMuted"> vouched <Text variant="bodyStrong">{v.skill}</Text></Text> : null}
              {v.note ? <Text variant="caption" color="textMuted">"{v.note}"</Text> : null}
            </Box>
          </Box>
        )
      })}
    </Box>
  )
}

function VerificationPanel({ id, isOwn }: { id: string; isOwn: boolean }) {
  const { data: report } = useVerification(id, isOwn) as { data: any }
  const request = useRequestVerification(id)
  if (!isOwn) return null

  const busy = isVerificationBusy(report)
  const verified = !!report?.verified
  return (
    <Box gap={2} borderWidth={1} borderRadius={4} padding={4} style={{ borderColor: 'rgba(0,0,0,0.12)' }}>
      <Box flexDirection="row" alignItems="center" justifyContent="space-between">
        <Text variant="bodyStrong">Vinden verification</Text>
        <Badge color={verified ? 'success' : busy ? 'warning' : 'neutral'}>{verificationStateLabel(report)}</Badge>
      </Box>
      {report?.confidence != null ? (
        <Text variant="caption" color="textMuted">Confidence {report.confidence} · score {report.workScore ?? '—'}</Text>
      ) : null}
      {!verified ? (
        <Button size={2} variant="soft" disabled={busy || request.isPending} onPress={() => request.mutate()}>
          {request.isPending || busy ? 'Verifying…' : 'Request verification'}
        </Button>
      ) : null}
    </Box>
  )
}

function WorkView({ id }: { id: string }) {
  const { user } = useAuth()
  const { data: work } = useWork(id)
  const { vouch, toggleSave } = useWorkActions(id)

  const isOwn = work.authorId === user?.id

  return (
    <ScrollView contentContainerStyle={{ paddingBottom: 32 }}>
      <Box flexDirection="row" alignItems="center" justifyContent="space-between" paddingHorizontal={5} paddingVertical={3}>
        <IconButton name="arrowLeft" accessibilityLabel="Back" variant="ghost" color="neutral" onPress={() => router.back()} />
        <IconButton name="bookmark" accessibilityLabel={work.isSaved ? 'Unsave' : 'Save'} variant="ghost" color={work.isSaved ? 'accent' : 'neutral'} onPress={() => toggleSave.mutate()} />
      </Box>

      <Box height={150} style={{ backgroundColor: work.coverColor }} />

      <Box paddingHorizontal={5} paddingTop={4} gap={4}>
        <Pressable disabled={!work.authorUsername} onPress={() => work.authorUsername && router.push(`/profile/${work.authorUsername}`)} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          {work.authorAvatarUrl ? (
            <Image source={{ uri: work.authorAvatarUrl }} style={{ width: 36, height: 36, borderRadius: 18 }} />
          ) : (
            <Box width={36} height={36} borderRadius="full" backgroundColor="surfaceHover" />
          )}
          <Box>
            <Text variant="bodyStrong">{work.authorName}</Text>
            <Text variant="caption" color="textMuted">{work.typeLabel} · {work.dateLabel}</Text>
          </Box>
        </Pressable>

        <Text variant="heading">{work.title}</Text>

        <Box alignSelf="flex-start">
          <Badge color="success">Verified work</Badge>
        </Box>

        {work.summary ? <Text variant="body" color="textMuted">{work.summary}</Text> : null}

        {work.blocks.map((b: any) => (
          <Text key={b.key} variant="body" color="textMuted">{b.text}</Text>
        ))}

        {work.links.length > 0 ? (
          <Box gap={2}>
            <Text variant="title">Links</Text>
            {work.links.map((l: any) => (
              <Pressable key={l.url} onPress={() => Linking.openURL(l.url)} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Icon name="link" size="sm" color="accent" />
                <Text variant="body" color="accentText">{l.label}</Text>
              </Pressable>
            ))}
          </Box>
        ) : null}

        {work.skills.length > 0 ? (
          <Box gap={2}>
            <Text variant="title">Skills</Text>
            <Text variant="caption" color="textMuted">
              {isOwn ? 'Skills listed for this work.' : 'Tap a skill to vouch for it.'}
            </Text>
            <Box flexDirection="row" flexWrap="wrap" gap={2}>
              {work.skills.map((s: string) => (
                <Tag
                  key={s}
                  selected={work.myVouchedSkills.includes(s.toLowerCase())}
                  onPress={isOwn ? undefined : () => vouch.mutate({ skill: s.toLowerCase() })}
                >
                  {s}
                </Tag>
              ))}
            </Box>
          </Box>
        ) : null}

        <Box flexDirection="row" alignItems="center" gap={5}>
          <Box flexDirection="row" alignItems="center" gap={1}><Icon name="check" size="sm" color="textMuted" /><Text variant="caption" color="textMuted">{formatWorkCount(work.vouchCount)} vouches</Text></Box>
          <Pressable onPress={() => router.push(`/posts/${id}/comments`)} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <Icon name="comment" size="sm" color="textMuted" /><Text variant="caption" color="textMuted">{formatWorkCount(work.commentCount)}</Text>
          </Pressable>
          <Box flexDirection="row" alignItems="center" gap={1}><Icon name="eye" size="sm" color="textMuted" /><Text variant="caption" color="textMuted">{formatWorkCount(work.viewCount)}</Text></Box>
        </Box>

        <VerificationPanel id={id} isOwn={isOwn} />

        <Box>
          <Text variant="title" style={{ marginBottom: 8 }}>Vouches</Text>
          <QueryBoundary key={`vouches-${id}`}>
            <VouchList id={id} />
          </QueryBoundary>
        </Box>
      </Box>
    </ScrollView>
  )
}

// Port of frontend/src/features/work/WorkDetailScreen.jsx — replaces the
// VouchSheet skill-picker bottom sheet with tapping a skill Tag directly
// (simpler, no multi-select-with-note flow).
export default function WorkDetailScreen({ id }: { id: string }) {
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
        <WorkView id={id} />
      </QueryBoundary>
    </Box>
  )
}
