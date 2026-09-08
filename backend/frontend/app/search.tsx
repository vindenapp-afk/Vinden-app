/**
 * Search — Figma 4596:25176. A search header (back + field), a horizontally scrollable
 * category tab row (All / Posts / People / Communities / Events / Companies / Jobs / …),
 * and per-category results. Wired to GET /search (debounced):
 *  - empty query → Recent searches (GET /search/recent), tap to re-run
 *  - All → grouped sections (Posts / People / Communities / Events) each with "See all"
 *  - Posts → compact rows (open the post detail) · People/Communities/Companies → PersonCard · Events → EventCard
 *  - Companies/Jobs have no `all` bucket server-side, so they only render on their own tab
 *  - Products / Tags → "Coming Soon…" · no matches → empty state
 * Results deep-link: people → profile, communities → community, events → event,
 * companies → company page, jobs → job detail.
 * Post results are bare FTS docs, so they render as title/snippet rows rather than full cards.
 */
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, TextInput } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { useTheme } from '@shopify/restyle';
import { Box, Text, Icon } from '@hatch/ui';
import type { Theme } from '@hatch/ui';
import { PersonCard, type SearchPerson } from '@/components/home/PersonCard';
import { EventCard, type SearchEvent } from '@/components/home/EventCard';
import {
  useSearch,
  mapPerson,
  mapCommunity,
  mapCompany,
  mapEvent,
  type SearchTab,
  type ApiPostResult,
  type ApiPerson,
  type ApiCommunity,
  type ApiCompanyResult,
  type ApiEventResult,
  type ApiJobResult,
  type SearchAllResponse,
  type SearchPagedResponse,
} from '@/lib/search';

const TABS = [
  'All',
  'Posts',
  'People',
  'Communities',
  'Events',
  'Companies',
  'Jobs',
  'Products',
  'Tags',
] as const;
type Tab = (typeof TABS)[number];
const COMING_SOON: Tab[] = ['Products', 'Tags'];

function tabToApiType(t: Tab): SearchTab | null {
  switch (t) {
    case 'All':
      return 'all';
    case 'Posts':
      return 'posts';
    case 'People':
      return 'people';
    case 'Communities':
      return 'communities';
    case 'Events':
      return 'events';
    case 'Companies':
      return 'company';
    case 'Jobs':
      return 'job';
    default:
      return null; // Products / Tags
  }
}

type Results = {
  posts: ApiPostResult[];
  people: SearchPerson[];
  communities: SearchPerson[];
  events: SearchEvent[];
  companies: SearchPerson[];
  jobs: ApiJobResult[];
};
const EMPTY: Results = { posts: [], people: [], communities: [], events: [], companies: [], jobs: [] };

function SectionHeader({ title, onSeeAll, action }: { title: string; onSeeAll?: () => void; action?: React.ReactNode }) {
  return (
    <Box
      flexDirection="row"
      alignItems="center"
      justifyContent="space-between"
      paddingHorizontal={4}
      paddingVertical={1.5}
    >
      <Text variant="bodyStrong" color="textMuted">{title}</Text>
      {onSeeAll ? (
        <Pressable onPress={onSeeAll} hitSlop={6} accessibilityRole="button">
          <Text variant="label" color="accent">
            See all
          </Text>
        </Pressable>
      ) : (action ?? null)}
    </Box>
  );
}

function SearchPostRow({
  title,
  body,
  onPress,
}: {
  title: string | null;
  body: string | null;
  onPress: () => void;
}) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={title || body || 'Post'}>
      <Box
        flexDirection="row"
        alignItems="center"
        gap={3}
        paddingHorizontal={4}
        paddingVertical={3}
        borderBottomWidth={1}
        borderColor="border"
      >
        <Icon name="comment" size="md" color="textSubtle" />
        <Box flex={1} gap={1}>
          {title ? (
            <Text variant="bodyStrong" numberOfLines={1}>
              {title}
            </Text>
          ) : null}
          {body ? (
            <Text
              variant={title ? 'body' : 'bodyStrong'}
              color={title ? 'textMuted' : 'text'}
              numberOfLines={2}
              style={{ fontSize: 14 }}
            >
              {body}
            </Text>
          ) : null}
        </Box>
      </Box>
    </Pressable>
  );
}

function ComingSoon({ label }: { label: string }) {
  return (
    <Box flex={1} alignItems="center" justifyContent="center" paddingVertical={10} gap={3}>
      <Icon name="tag" size="lg" color="textSubtle" />
      <Text variant="body" color="textMuted">
        {label} — Coming Soon…
      </Text>
    </Box>
  );
}

function EmptyState({ query }: { query: string }) {
  return (
    <Box
      flex={1}
      alignItems="center"
      justifyContent="center"
      paddingHorizontal={6}
      paddingVertical={10}
      gap={4}
    >
      <Box
        width={220}
        height={220}
        borderRadius={6}
        backgroundColor="surfaceHover"
        alignItems="center"
        justifyContent="center"
      >
        <Icon name="search" size="lg" color="textSubtle" />
      </Box>
      <Text variant="title" style={{ textAlign: 'center' }}>
        No results for “{query}”
      </Text>
      <Text variant="body" color="textMuted" style={{ textAlign: 'center' }}>
        Try a different keyword or check the spelling.
      </Text>
    </Box>
  );
}

export default function SearchScreen() {
  const theme = useTheme<Theme>();
  const { search, recent: fetchRecent, clearRecent } = useSearch();
  const [query, setQuery] = useState('');
  const [debouncedQ, setDebouncedQ] = useState('');
  const [tab, setTab] = useState<Tab>('All');
  const [results, setResults] = useState<Results>(EMPTY);
  const [loading, setLoading] = useState(false);
  const [recent, setRecent] = useState<string[]>([]);

  const openPost = (id: string) => router.push({ pathname: '/post/[id]', params: { id } });
  const openPerson = (p: SearchPerson) =>
    p.username
      ? router.push({ pathname: '/profile/[username]', params: { username: p.username } })
      : Alert.alert(p.name, 'This person has not set up a profile yet.');
  const openCommunity = (id: string) => router.push({ pathname: '/community/[id]', params: { id } });
  const openEvent = (id: string) => router.push({ pathname: '/event/[id]', params: { id } });
  const openCompany = (id: string) => router.push({ pathname: '/company/[id]', params: { id } });
  const openJob = (id: string) => router.push({ pathname: '/job/[id]', params: { id } });
  const soon = (what: string) => Alert.alert(what, 'Coming soon.');
  const apiType = tabToApiType(tab);

  // Debounce the query.
  useEffect(() => {
    const t = setTimeout(() => setDebouncedQ(query.trim()), 300);
    return () => clearTimeout(t);
  }, [query]);

  // Load recent searches once.
  useEffect(() => {
    fetchRecent()
      .then((r) => setRecent(r.recent.map((x) => x.query)))
      .catch(() => {});
  }, [fetchRecent]);

  // Run the search whenever the debounced query or tab changes.
  useEffect(() => {
    if (!debouncedQ || !apiType) {
      setResults(EMPTY);
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    search(debouncedQ, apiType)
      .then((res) => {
        if (cancelled) return;
        if (res.type === 'all') {
          const r = res as SearchAllResponse;
          setResults({
            ...EMPTY,
            posts: r.posts ?? [],
            people: (r.people ?? []).map(mapPerson),
            communities: (r.communities ?? []).map(mapCommunity),
            events: (r.events ?? []).map(mapEvent),
          });
        } else {
          const r = res as SearchPagedResponse;
          setResults({
            ...EMPTY,
            posts: apiType === 'posts' ? (r.results as ApiPostResult[]) : [],
            people: apiType === 'people' ? (r.results as ApiPerson[]).map(mapPerson) : [],
            communities:
              apiType === 'communities' ? (r.results as ApiCommunity[]).map(mapCommunity) : [],
            events: apiType === 'events' ? (r.results as ApiEventResult[]).map(mapEvent) : [],
            companies:
              apiType === 'company' ? (r.results as ApiCompanyResult[]).map(mapCompany) : [],
            jobs: apiType === 'job' ? (r.results as ApiJobResult[]) : [],
          });
        }
      })
      .catch(() => {
        if (!cancelled) setResults(EMPTY);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [debouncedQ, apiType, search]);

  const totalResults =
    results.posts.length +
    results.people.length +
    results.communities.length +
    results.events.length +
    results.companies.length +
    results.jobs.length;

  return (
    <Box flex={1} backgroundColor="bg">
      <SafeAreaView style={{ flex: 1 }} edges={['top']}>
        {/* Search header */}
        <Box
          flexDirection="row"
          alignItems="center"
          gap={3}
          paddingHorizontal={4}
          paddingVertical={2}
        >
          <Pressable
            onPress={() => router.back()}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Back"
          >
            <Box width={32} height={32} alignItems="center" justifyContent="center">
              <Icon name="arrowLeft" size="lg" color="text" />
            </Box>
          </Pressable>
          <Box
            flex={1}
            flexDirection="row"
            alignItems="center"
            gap={2}
            backgroundColor="surface"
            borderWidth={1}
            borderColor="accent"
            borderRadius="full"
            paddingHorizontal={3}
            style={{ height: 40 }}
          >
            <Icon name="search" size="sm" color="textSubtle" />
            <TextInput
              placeholder="Search Hatch"
              placeholderTextColor={theme.colors.textSubtle}
              value={query}
              onChangeText={setQuery}
              autoFocus
              returnKeyType="search"
              accessibilityLabel="Search"
              style={{ flex: 1, fontSize: 14, lineHeight: 20, color: theme.colors.text, padding: 0 }}
            />
            {query.length > 0 ? (
              <Pressable
                onPress={() => setQuery('')}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel="Clear search"
              >
                <Icon name="close" size="sm" color="textMuted" />
              </Pressable>
            ) : null}
          </Box>
        </Box>

        {/* Category tabs */}
        <Box borderBottomWidth={1} borderColor="border">
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ paddingHorizontal: 16, gap: 16 }}
          >
            {TABS.map((t) => {
              const active = t === tab;
              return (
                <Pressable
                  key={t}
                  onPress={() => setTab(t)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                >
                  <Box
                    paddingVertical={3}
                    borderBottomWidth={1}
                    borderColor={active ? 'accent' : 'transparent'}
                  >
                    <Text variant="label" color={active ? 'accent' : 'textMuted'}>
                      {t}
                    </Text>
                  </Box>
                </Pressable>
              );
            })}
          </ScrollView>
        </Box>

        {/* Results */}
        {COMING_SOON.includes(tab) ? (
          <ComingSoon label={tab} />
        ) : !debouncedQ ? (
          <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
            {recent.length > 0 ? (
              <>
                <SectionHeader
                  title="Recent"
                  action={
                    <Pressable
                      onPress={() => {
                        const snapshot = recent;
                        setRecent([]); // optimistic — the list is the only feedback
                        clearRecent().catch(() => {
                          setRecent(snapshot);
                          Alert.alert('Could not clear', 'Please try again.');
                        });
                      }}
                      hitSlop={6}
                      accessibilityRole="button"
                      accessibilityLabel="Clear recent searches"
                    >
                      <Text variant="label" color="accent">Clear</Text>
                    </Pressable>
                  }
                />
                {recent.map((r) => (
                  <Pressable
                    key={r}
                    onPress={() => setQuery(r)}
                    accessibilityRole="button"
                    accessibilityLabel={`Search ${r}`}
                  >
                    <Box
                      flexDirection="row"
                      alignItems="center"
                      gap={3}
                      paddingHorizontal={4}
                      paddingVertical={3}
                    >
                      <Icon name="search" size="md" color="textSubtle" />
                      <Text variant="body">{r}</Text>
                    </Box>
                  </Pressable>
                ))}
              </>
            ) : (
              <Box padding={8} alignItems="center" gap={2}>
                <Text variant="bodyStrong">Search Hatch</Text>
                <Text variant="body" color="textMuted" style={{ textAlign: 'center' }}>
                  Find people, posts, communities and events.
                </Text>
              </Box>
            )}
          </ScrollView>
        ) : loading ? (
          <Box flex={1} alignItems="center" justifyContent="center">
            <ActivityIndicator color={theme.colors.accent} />
          </Box>
        ) : totalResults === 0 ? (
          <EmptyState query={query} />
        ) : (
          <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
            {/* Posts */}
            {(tab === 'All' || tab === 'Posts') && results.posts.length > 0 ? (
              <>
                <SectionHeader
                  title="Posts"
                  onSeeAll={tab === 'All' ? () => setTab('Posts') : undefined}
                />
                {(tab === 'All' ? results.posts.slice(0, 3) : results.posts).map((p) => (
                  <SearchPostRow
                    key={p.entityId}
                    title={p.title}
                    body={p.body}
                    onPress={() => openPost(p.entityId)}
                  />
                ))}
              </>
            ) : null}

            {/* People */}
            {(tab === 'All' || tab === 'People') && results.people.length > 0 ? (
              <>
                <SectionHeader
                  title="People"
                  onSeeAll={tab === 'All' ? () => setTab('People') : undefined}
                />
                {(tab === 'All' ? results.people.slice(0, 3) : results.people).map((p) => (
                  <PersonCard key={p.id} person={p} onPress={() => openPerson(p)} />
                ))}
              </>
            ) : null}

            {/* Communities */}
            {(tab === 'All' || tab === 'Communities') && results.communities.length > 0 ? (
              <>
                <SectionHeader
                  title="Communities"
                  onSeeAll={tab === 'All' ? () => setTab('Communities') : undefined}
                />
                {(tab === 'All' ? results.communities.slice(0, 3) : results.communities).map((c) => (
                  <PersonCard key={c.id} person={c} onPress={() => openCommunity(c.id)} />
                ))}
              </>
            ) : null}

            {/* Companies — own tab only; `all` has no company bucket server-side. */}
            {tab === 'Companies' && results.companies.length > 0 ? (
              <>
                <SectionHeader title="Companies" />
                {results.companies.map((c) => (
                  <PersonCard key={c.id} person={c} onPress={() => openCompany(c.id)} />
                ))}
              </>
            ) : null}

            {/* Jobs — own tab only, same reason */}
            {tab === 'Jobs' && results.jobs.length > 0 ? (
              <>
                <SectionHeader title="Jobs" />
                {results.jobs.map((j) => (
                  <SearchPostRow
                    key={j.id}
                    title={j.roleTitle}
                    body={j.companyName}
                    onPress={() => openJob(j.id)}
                  />
                ))}
              </>
            ) : null}

            {/* Events */}
            {(tab === 'All' || tab === 'Events') && results.events.length > 0 ? (
              <>
                <SectionHeader
                  title="Events"
                  onSeeAll={tab === 'All' ? () => setTab('Events') : undefined}
                />
                <Box paddingHorizontal={4} gap={3} paddingBottom={4}>
                  {(tab === 'All' ? results.events.slice(0, 3) : results.events).map((e) => (
                    <EventCard
                      key={e.id}
                      event={e}
                      onPress={() => openEvent(e.id)}
                      onSave={() => openEvent(e.id)}
                      onAttend={() => openEvent(e.id)}
                    />
                  ))}
                </Box>
              </>
            ) : null}

            <Box height={24} />
          </ScrollView>
        )}
      </SafeAreaView>
    </Box>
  );
}
