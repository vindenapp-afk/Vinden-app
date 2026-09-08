/**
 * Jobs tab. Figma "Jobs" list (7674:52102) + "Jobs Empty" (8013:11091) + "Saved & Applied"
 * (8210:7304). Recommended / Saved / Applied tabs over a list of JobCard; the header shows the
 * user's target role (from preferences) + a preferences entry. The personalised feed comes from
 * saved preferences, so an unset profile shows a "set preferences" empty state.
 *   GET /jobs · /jobs/saved · /jobs/applied · POST /jobs/:id/save · /jobs/:id/apply
 */
import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Pressable, RefreshControl } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useFocusEffect } from 'expo-router';
import { useTheme } from '@shopify/restyle';
import { Box, Text, Button, Icon } from '@hatch/ui';
import type { Theme } from '@hatch/ui';
import { JobCard } from '@/components/jobs/JobCard';
import { useJobs, mapJobCard, type JobCardVM } from '@/lib/jobs';

const TABS = ['Discover', 'Saved', 'Applied'] as const;
type Tab = (typeof TABS)[number];

export default function JobsScreen() {
  const theme = useTheme<Theme>();
  const { list, saved, applied, getPreferences, save } = useJobs();
  const [tab, setTab] = useState<Tab>('Discover');
  const [items, setItems] = useState<JobCardVM[]>([]);
  const [recommendations, setRecommendations] = useState<JobCardVM[]>([]);
  const [role, setRole] = useState<string | null>(null);
  const [prefsSet, setPrefsSet] = useState(true);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setError(null);
      const prefs = await getPreferences().catch(() => null);
      if (prefs) {
        setPrefsSet(prefs.preferencesSet);
        setRole(prefs.preferences?.role ?? null);
      }
      const res = tab === 'Saved' ? await saved() : tab === 'Applied' ? await applied() : await list();
      setItems((res.items ?? []).map(mapJobCard));
      // Preferences are hard filters, so a narrow set can legitimately match
      // nothing. The API already answers that case with `recommendations`
      // (ranked by résumé/skill overlap) — showing them beats a dead end.
      setRecommendations((res.recommendations ?? []).map(mapJobCard));
    } catch (e: any) {
      setError(e?.message ?? 'Could not load jobs.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [tab, list, saved, applied, getPreferences]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    load();
  }, [load]);

  const onSave = useCallback(
    (id: string) => {
      setItems((prev) => prev.map((j) => (j.id === id ? { ...j, isSaved: !j.isSaved } : j)));
      save(id)
        .then(() => load())
        .catch((e: any) => {
          setItems((prev) => prev.map((j) => (j.id === id ? { ...j, isSaved: !j.isSaved } : j)));
          Alert.alert('Could not save', e?.message ?? 'Please try again.');
        });
    },
    [save, load],
  );

  const openJob = (id: string) => router.push({ pathname: '/job/[id]', params: { id } });

  const showPrefsEmpty = tab === 'Discover' && !prefsSet && !loading && !error && items.length === 0;
  // Fall back to the API's ranked suggestions when strict filtering matched nothing.
  const showRecommendations =
    tab === 'Discover' && !loading && !error && items.length === 0 && recommendations.length > 0;

  return (
    <Box flex={1} backgroundColor="bg">
      <SafeAreaView style={{ flex: 1 }} edges={['top']}>
        {/* Header */}
        <Box flexDirection="row" alignItems="center" justifyContent="space-between" paddingHorizontal={4} paddingVertical={2}>
          <Box flex={1}>
            <Text variant="title" numberOfLines={1}>{role || 'Jobs'}</Text>
            {role ? <Text variant="caption" color="textMuted">Recommended for you</Text> : null}
          </Box>
          <Pressable onPress={() => router.push('/job/preferences')} hitSlop={8} accessibilityRole="button" accessibilityLabel="Job preferences">
            <Icon name="settings" size="md" color="text" />
          </Pressable>
        </Box>

        {/* Tabs */}
        <Box flexDirection="row" alignItems="center" gap={4} paddingHorizontal={4} paddingBottom={2} borderBottomWidth={1} borderColor="border">
          {TABS.map((t) => {
            const active = t === tab;
            return (
              <Pressable
                key={t}
                onPress={() => {
                  setTab(t);
                  setLoading(true);
                }}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
              >
                <Text variant="label" color={active ? 'accent' : 'textMuted'}>{t}</Text>
              </Pressable>
            );
          })}
        </Box>

        {showPrefsEmpty ? (
          <Box flex={1} alignItems="center" justifyContent="center" gap={4} padding={6}>
            <Box width={120} height={120} borderRadius="full" backgroundColor="surfaceHover" alignItems="center" justifyContent="center">
              <Icon name="settings" size="lg" color="textSubtle" />
            </Box>
            <Text variant="title" style={{ textAlign: 'center' }}>Set your job preferences</Text>
            <Text variant="body" color="textMuted" style={{ textAlign: 'center' }}>
              Tell us the role, work mode, and job types you want and we&apos;ll match you with jobs.
            </Text>
            <Button variant="solid" color="accent" size={3} onPress={() => router.push('/job/preferences')}>Set preferences</Button>
          </Box>
        ) : (
          <FlatList removeClippedSubviews={false}
            data={showRecommendations ? recommendations : items}
            keyExtractor={(j) => j.id}
            contentContainerStyle={
              (showRecommendations ? recommendations : items).length === 0
                ? { flexGrow: 1 }
                : undefined
            }
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={theme.colors.accent} />}
            ListHeaderComponent={
              showRecommendations ? (
                <Box gap={2} padding={4}>
                  <Text variant="bodyStrong">No exact matches — you might like</Text>
                  <Text variant="caption" color="textMuted">
                    Nothing matched every preference you set. Widen your role, salary or work mode to
                    see more.
                  </Text>
                  <Button variant="soft" color="accent" size={2} onPress={() => router.push('/job/preferences')}>
                    Adjust preferences
                  </Button>
                </Box>
              ) : null
            }
            renderItem={({ item }) => (
              <JobCard job={item} onPress={() => openJob(item.id)} onSave={() => onSave(item.id)} />
            )}
            showsVerticalScrollIndicator={false}
            ListEmptyComponent={
              loading ? (
                <Box flex={1} alignItems="center" justifyContent="center" paddingVertical={10}>
                  <ActivityIndicator color={theme.colors.accent} />
                </Box>
              ) : error ? (
                <Box flex={1} alignItems="center" justifyContent="center" gap={3} padding={6}>
                  <Icon name="eyeOff" size="lg" color="textMuted" />
                  <Text variant="body" color="textMuted" style={{ textAlign: 'center' }}>{error}</Text>
                  <Button variant="soft" color="accent" size={2} onPress={load}>Try again</Button>
                </Box>
              ) : (
                <Box flex={1} alignItems="center" justifyContent="center" gap={2} padding={6}>
                  <Icon name="tag" size="lg" color="textSubtle" />
                  <Text variant="title" style={{ textAlign: 'center' }}>
                    {tab === 'Saved' ? 'No saved jobs' : tab === 'Applied' ? 'No applications yet' : 'No jobs to show'}
                  </Text>
                  <Text variant="body" color="textMuted" style={{ textAlign: 'center' }}>
                    {tab === 'Saved'
                      ? 'Jobs you save will appear here.'
                      : tab === 'Applied'
                        ? 'Jobs you apply to will appear here.'
                        : 'Nothing matched your preferences. Try widening your role, salary range or work mode.'}
                  </Text>
                  {tab === 'Discover' ? (
                    <Button variant="soft" color="accent" size={2} onPress={() => router.push('/job/preferences')}>
                      Adjust preferences
                    </Button>
                  ) : null}
                </Box>
              )
            }
          />
        )}
      </SafeAreaView>
    </Box>
  );
}
