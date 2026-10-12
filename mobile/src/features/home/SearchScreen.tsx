import { useState } from 'react'
import { Pressable, ScrollView } from 'react-native'
import { router } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Box, Text, IconButton, TextField, Tag, Avatar, Icon } from '@hatch/ui'
import { useSearchResults, useRecentSearches, useClearRecentSearches, useDebounced } from '../../services/search.hooks'
import { SEARCH_TABS } from '../../services/search'

// Port of frontend/src/features/home/SearchScreen.jsx.
function Row({ title, subtitle, left, onPress }: { title: string; subtitle?: string; left?: React.ReactNode; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, borderBottomWidth: 1, borderColor: 'rgba(0,0,0,0.06)' }}>
      {left}
      <Box flex={1}>
        <Text variant="bodyStrong" numberOfLines={1}>{title}</Text>
        {subtitle ? <Text variant="caption" color="textMuted" numberOfLines={2}>{subtitle}</Text> : null}
      </Box>
      <Icon name="chevronRight" size="sm" />
    </Pressable>
  )
}

function Section({ title, show, children }: { title: string | null; show: boolean; children: React.ReactNode }) {
  if (!show) return null
  return (
    <Box gap={1}>
      {title ? <Text variant="title">{title}</Text> : null}
      {children}
    </Box>
  )
}

function Results({ query, tab }: { query: string; tab: string }) {
  const { data, isLoading, isError } = useSearchResults(query, tab)

  if (isLoading) return <Text variant="body" color="textMuted">Searching…</Text>
  if (isError) return <Text variant="body" color="textMuted">Search is unavailable right now.</Text>
  if (!data) return null

  const { posts = [], people = [], communities = [], events = [] } = data as any
  if (posts.length + people.length + communities.length + events.length === 0) {
    return <Text variant="body" color="textMuted" style={{ textAlign: 'center', paddingVertical: 32 }}>No results found for “{query.trim()}”.</Text>
  }

  const showAll = tab === 'all'
  const slice = (arr: any[], n: number) => (showAll ? arr.slice(0, n) : arr)

  return (
    <Box gap={5}>
      <Section title={showAll ? 'People' : null} show={(showAll || tab === 'people') && people.length > 0}>
        {slice(people, 3).map((p) => (
          <Row
            key={p.id}
            title={p.name}
            subtitle={p.headline}
            left={<Avatar uri={p.avatarUrl ?? undefined} name={p.name} size="md" />}
            onPress={() => p.username && router.push(`/profile/${p.username}` as any)}
          />
        ))}
      </Section>
      <Section title={showAll ? 'Communities' : null} show={(showAll || tab === 'communities') && communities.length > 0}>
        {slice(communities, 3).map((c) => (
          <Row key={c.id} title={c.name} subtitle={c.stat} onPress={() => router.push(`/community/${c.id}` as any)} />
        ))}
      </Section>
      <Section title={showAll ? 'Events' : null} show={(showAll || tab === 'events') && events.length > 0}>
        {slice(events, 3).map((e) => (
          <Row key={e.id} title={e.title} subtitle={[e.dateLabel, e.venue].filter(Boolean).join(' · ')} onPress={() => router.push(`/events/${e.id}` as any)} />
        ))}
      </Section>
      <Section title={showAll ? 'Posts' : null} show={(showAll || tab === 'posts') && posts.length > 0}>
        {slice(posts, 5).map((p) => (
          <Row key={p.id} title={p.title || p.body || 'View post'} subtitle={p.title ? p.body : undefined} onPress={() => router.push(`/posts/${p.id}` as any)} />
        ))}
      </Section>
    </Box>
  )
}

export default function SearchScreen() {
  const insets = useSafeAreaInsets()
  const [query, setQuery] = useState('')
  const [tab, setTab] = useState('all')
  const debounced = useDebounced(query, 300)
  const isSearching = debounced.trim().length > 0

  const { data: recent = [] } = useRecentSearches() as { data: string[] }
  const clearRecent = useClearRecentSearches()

  return (
    <Box flex={1} backgroundColor="bg" style={{ paddingTop: insets.top + 8 }}>
      <Box flexDirection="row" alignItems="center" gap={2} paddingHorizontal={4} marginBottom={3}>
        <IconButton name="arrowLeft" accessibilityLabel="Back" variant="ghost" color="neutral" onPress={() => router.back()} />
        <Box flex={1}>
          <TextField size={3} placeholder="Search" accessibilityLabel="Search" autoFocus autoCapitalize="none" value={query} onChangeText={setQuery} />
        </Box>
        {query ? <IconButton name="close" accessibilityLabel="Clear" variant="ghost" color="neutral" onPress={() => setQuery('')} /> : null}
      </Box>

      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 48, gap: 16 }}>
        {isSearching ? (
          <>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
              {SEARCH_TABS.map((t) => (
                <Tag key={t.key} selected={tab === t.key} onPress={() => setTab(t.key)}>{t.label}</Tag>
              ))}
            </ScrollView>
            <Results query={debounced} tab={tab} />
          </>
        ) : (
          <Box gap={1}>
            <Box flexDirection="row" alignItems="center" justifyContent="space-between">
              <Text variant="title">Recent</Text>
              {recent.length > 0 ? (
                <Pressable onPress={() => clearRecent.mutate()} accessibilityRole="button"><Text variant="label" color="textMuted">Clear</Text></Pressable>
              ) : null}
            </Box>
            {recent.length === 0 ? (
              <Text variant="body" color="textMuted" style={{ paddingVertical: 16 }}>Your recent searches will show up here.</Text>
            ) : (
              recent.map((r) => (
                <Pressable key={r} onPress={() => setQuery(r)} accessibilityRole="button" style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8 }}>
                  <Icon name="search" size="sm" />
                  <Text variant="body">{r}</Text>
                </Pressable>
              ))
            )}
          </Box>
        )}
      </ScrollView>
    </Box>
  )
}
