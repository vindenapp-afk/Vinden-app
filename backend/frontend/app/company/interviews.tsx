/**
 * Interviews — a company's interview schedule (Figma 7891:23428).
 * Tabs (Upcoming/Completed/Cancelled) over interview cards (candidate · role · time · mode).
 *   GET /companies/:id/interviews?tab=
 *
 * Note: Figma's 3-number "Interview Summary" tiles need cross-status totals the API
 * doesn't expose, so the tabs carry that role instead of faking counts.
 */
import React, { useCallback, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useTheme } from '@shopify/restyle';
import { Box, Text, Icon, IconButton } from '@hatch/ui';
import type { Theme } from '@hatch/ui';
import { CircleAvatar } from '@/components/home/CircleAvatar';
import { useRecruiting, interviewTimeLabel, INTERVIEW_TABS, type ApiInterview, type InterviewTab } from '@/lib/recruiting';

export default function InterviewsScreen() {
  const theme = useTheme<Theme>();
  const params = useLocalSearchParams<{ companyId: string }>();
  const companyId = String(params.companyId);
  const { companyInterviews } = useRecruiting();

  const [tab, setTab] = useState<InterviewTab>('upcoming');
  const [items, setItems] = useState<ApiInterview[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setError(null);
      const res = await companyInterviews(companyId, tab);
      setItems(res.items ?? []);
    } catch (e: any) {
      setError(e?.message ?? 'Could not load interviews.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [companyInterviews, companyId, tab]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const renderRow = ({ item }: { item: ApiInterview }) => (
    <Pressable
      onPress={() => router.push({ pathname: '/company/applicant', params: { applicationId: item.applicationId } })}
      accessibilityRole="button"
      accessibilityLabel={`Interview with ${item.candidate.name ?? 'candidate'}`}
    >
      <Box borderWidth={1} borderColor="border" borderRadius={6} backgroundColor="surface" padding={4} gap={3} marginHorizontal={4} marginBottom={3}>
        <Box flexDirection="row" alignItems="center" gap={3}>
          <CircleAvatar size={44} name={item.candidate.name ?? '?'} uri={undefined} />
          <Box flex={1} gap={0.5}>
            <Text variant="bodyStrong" numberOfLines={1}>{item.candidate.name ?? 'Candidate'}</Text>
            {item.candidate.headline ? <Text variant="caption" color="textMuted" numberOfLines={1}>{item.candidate.headline}</Text> : null}
          </Box>
          <Icon name="chevronRight" size="sm" color="textSubtle" />
        </Box>
        <Box flexDirection="row" alignItems="center" gap={2} flexWrap="wrap">
          <Box flexDirection="row" alignItems="center" gap={1}>
            <Icon name="tag" size="sm" color="textMuted" />
            <Text variant="caption" color="textMuted">{item.roleTitle}</Text>
          </Box>
          <Box flexDirection="row" alignItems="center" gap={1}>
            <Icon name="calendar" size="sm" color="accent" />
            <Text variant="label" color="text">{interviewTimeLabel(item.scheduledAt)}</Text>
          </Box>
          <Text variant="caption" color="textMuted">· {item.mode === 'in_person' ? 'In person' : 'Online'} · {item.durationMinutes}m</Text>
        </Box>
      </Box>
    </Pressable>
  );

  return (
    <Box flex={1} backgroundColor="bg">
      <SafeAreaView style={{ flex: 1 }} edges={['top']}>
        <Box flexDirection="row" alignItems="center" justifyContent="space-between" paddingHorizontal={2} paddingVertical={1} borderBottomWidth={1} borderColor="border">
          <IconButton name="chevronLeft" accessibilityLabel="Back" variant="ghost" color="neutral" size={2} onPress={() => router.back()} />
          <Text variant="title">Interviews</Text>
          <Box width={40} />
        </Box>

        <Box borderBottomWidth={1} borderColor="border" flexDirection="row" paddingHorizontal={4}>
          {INTERVIEW_TABS.map((t) => {
            const active = tab === t.key;
            return (
              <Pressable key={t.key} onPress={() => { setTab(t.key); setLoading(true); }} accessibilityRole="button" accessibilityState={{ selected: active }} style={{ flex: 1 }}>
                <Box alignItems="center" paddingVertical={3} borderBottomWidth={1} borderColor={active ? 'accent' : 'transparent'}>
                  <Text variant="label" color={active ? 'accent' : 'textMuted'}>{t.label}</Text>
                </Box>
              </Pressable>
            );
          })}
        </Box>

        <FlatList removeClippedSubviews={false}
          data={items}
          keyExtractor={(i) => i.interviewId}
          contentContainerStyle={items.length === 0 ? { flexGrow: 1 } : { paddingTop: 12 }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} tintColor={theme.colors.accent} />}
          renderItem={renderRow}
          showsVerticalScrollIndicator={false}
          ListEmptyComponent={
            loading ? (
              <Box flex={1} alignItems="center" justifyContent="center" paddingVertical={10}><ActivityIndicator color={theme.colors.accent} /></Box>
            ) : error ? (
              <Box flex={1} alignItems="center" justifyContent="center" gap={3} padding={6}>
                <Icon name="eyeOff" size="lg" color="textMuted" />
                <Text variant="body" color="textMuted" style={{ textAlign: 'center' }}>{error}</Text>
                <Pressable onPress={load}><Text variant="label" color="accent">Try again</Text></Pressable>
              </Box>
            ) : (
              <Box flex={1} alignItems="center" justifyContent="center" gap={2} padding={6}>
                <Icon name="calendar" size="lg" color="textSubtle" />
                <Text variant="body" color="textMuted" style={{ textAlign: 'center' }}>No {tab} interviews.</Text>
              </Box>
            )
          }
        />
      </SafeAreaView>
    </Box>
  );
}
