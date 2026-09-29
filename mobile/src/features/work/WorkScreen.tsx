import { Pressable, ScrollView } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { router } from 'expo-router'
import { Box, Text, Button, IconButton, Tag, Badge, Icon } from '@hatch/ui'
import { QueryBoundary } from '../../components/QueryBoundary'
import { useState } from 'react'
import { useWorkFeed } from '../../services/works.hooks'
import { WORK_SCOPES, WORK_SORTS } from '../../services/works'

function formatWorkCount(n: number) {
  const v = Number(n) || 0
  if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`
  if (v >= 1_000) return `${(v / 1_000).toFixed(1).replace(/\.0$/, '')}K`
  return String(v)
}

function WorkCard({ work }: { work: any }) {
  return (
    <Pressable onPress={() => router.push(`/work/${work.id}`)}>
      <Box borderWidth={1} borderRadius={4} padding={4} backgroundColor="surface" style={{ borderColor: 'rgba(0,0,0,0.08)' }}>
        <Box flexDirection="row" alignItems="center" gap={2}>
          <Box width={36} height={36} borderRadius="full" style={{ backgroundColor: work.coverColor }} />
          <Box flex={1}>
            <Text variant="bodyStrong" numberOfLines={1}>{work.authorName}</Text>
            <Text variant="caption" color="textMuted">{work.typeLabel} · {work.dateLabel}</Text>
          </Box>
        </Box>

        <Text variant="title" style={{ marginTop: 12 }}>{work.title}</Text>

        {work.awaitingVerification ? (
          <Box marginTop={2}><Badge color="warning">Awaiting verification</Badge></Box>
        ) : null}

        {work.summary ? <Text variant="body" color="textMuted" style={{ marginTop: 8 }} numberOfLines={3}>{work.summary}</Text> : null}

        <Box height={150} borderRadius={3} marginTop={3} style={{ backgroundColor: work.coverColor }} />

        {work.skills.length > 0 ? (
          <Box flexDirection="row" flexWrap="wrap" gap={2} marginTop={3}>
            {work.skills.map((s: string) => <Tag key={s} selected={work.myVouchedSkills.includes(s)}>{s}</Tag>)}
          </Box>
        ) : null}

        <Box flexDirection="row" alignItems="center" gap={5} marginTop={3}>
          <Box flexDirection="row" alignItems="center" gap={1}><Icon name="check" size="sm" color="textMuted" /><Text variant="caption" color="textMuted">{formatWorkCount(work.vouchCount)}</Text></Box>
          <Box flexDirection="row" alignItems="center" gap={1}><Icon name="comment" size="sm" color="textMuted" /><Text variant="caption" color="textMuted">{formatWorkCount(work.commentCount)}</Text></Box>
          <Box flexDirection="row" alignItems="center" gap={1}><Icon name="eye" size="sm" color="textMuted" /><Text variant="caption" color="textMuted">{formatWorkCount(work.viewCount)}</Text></Box>
        </Box>
      </Box>
    </Pressable>
  )
}

function WorkFeed({ scope, sort }: { scope: string; sort: string }) {
  const { data, hasNextPage, fetchNextPage, isFetchingNextPage } = useWorkFeed({ scope, sort })

  if (data.isEmpty || data.works.length === 0) {
    return (
      <Box alignItems="center" gap={3} paddingVertical={9} paddingHorizontal={5}>
        <Text variant="bodyStrong" style={{ textAlign: 'center' }}>
          {scope === 'following' ? "You're not following anyone yet" : scope === 'communities' ? 'No community work yet' : 'No work to show'}
        </Text>
        <Text variant="body" color="textMuted" style={{ textAlign: 'center' }}>
          {scope === 'following'
            ? 'Follow people whose work you like and it will show up here.'
            : scope === 'communities'
              ? 'Join a community to see work its members share.'
              : 'Check back soon.'}
        </Text>
        {scope === 'communities' ? <Button size={2} onPress={() => router.push('/(tabs)/community' as any)}>Browse communities</Button> : null}
      </Box>
    )
  }

  return (
    <Box gap={4} paddingHorizontal={5} paddingBottom={6}>
      {data.works.map((w: any) => <WorkCard key={w.id} work={w} />)}
      {hasNextPage ? (
        <Box alignItems="center" paddingTop={2}>
          <Button size={2} variant="soft" color="neutral" disabled={isFetchingNextPage} onPress={() => fetchNextPage()}>
            {isFetchingNextPage ? 'Loading…' : 'Load more'}
          </Button>
        </Box>
      ) : null}
    </Box>
  )
}

// Port of frontend/src/features/work/WorkScreen.jsx.
export default function WorkScreen() {
  const insets = useSafeAreaInsets()
  const [scope, setScope] = useState('discover')
  const [sort, setSort] = useState('recommended')

  return (
    <Box flex={1} backgroundColor="bg" style={{ paddingTop: insets.top + 8 }}>
      <Box flexDirection="row" alignItems="center" justifyContent="space-between" paddingHorizontal={5} marginBottom={3}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <Box flexDirection="row" gap={4}>
            {WORK_SCOPES.map((s) => (
              <Pressable key={s.key} onPress={() => setScope(s.key)}>
                <Text variant="bodyStrong" color={scope === s.key ? 'accentText' : 'textMuted'}>{s.label}</Text>
              </Pressable>
            ))}
          </Box>
        </ScrollView>
        <Box flexDirection="row" alignItems="center" gap={2}>
          <IconButton name="plus" accessibilityLabel="Add work" variant="ghost" color="neutral" onPress={() => router.push('/work/new')} />
          <Button size={2} variant="soft" color="neutral" onPress={() => router.push('/work/analytics')}>
            Analytics
          </Button>
        </Box>
      </Box>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 20, gap: 8, marginBottom: 12 }}>
        {WORK_SORTS.map((s) => (
          <Tag key={s.key} selected={sort === s.key} onPress={() => setSort(s.key)}>{s.label}</Tag>
        ))}
      </ScrollView>

      <QueryBoundary key={`${scope}-${sort}`}>
        <WorkFeed scope={scope} sort={sort} />
      </QueryBoundary>
    </Box>
  )
}
