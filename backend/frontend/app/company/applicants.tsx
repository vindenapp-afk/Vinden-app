/**
 * Applicants — the applicant list for a job (Figma 7888:16177).
 * Status tabs (All/New/Shortlisted/Interview/Rejected) over applicant rows that open
 * the applicant detail.
 *   GET /companies/:id/jobs/:jobId/applicants?status=
 */
import React, { useCallback, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useTheme } from '@shopify/restyle';
import { Box, Text, Icon, IconButton } from '@hatch/ui';
import type { Theme } from '@hatch/ui';
import { CircleAvatar } from '@/components/home/CircleAvatar';
import { useRecruiting, APPLICANT_TABS, type ApiApplicant, type ApplicantStatusTab } from '@/lib/recruiting';

const STATUS_LABEL: Record<string, { label: string; color: 'neutral' | 'success' | 'warning' | 'error' | 'accent' }> = {
  applied: { label: 'New', color: 'accent' },
  under_review: { label: 'In review', color: 'warning' },
  shortlisted: { label: 'Shortlisted', color: 'success' },
  interview: { label: 'Interview', color: 'accent' },
  rejected: { label: 'Rejected', color: 'error' },
  hired: { label: 'Hired', color: 'success' },
};

export default function ApplicantsScreen() {
  const theme = useTheme<Theme>();
  const params = useLocalSearchParams<{ companyId: string; jobId: string }>();
  const companyId = String(params.companyId);
  const jobId = String(params.jobId);
  const { applicants } = useRecruiting();

  const [tab, setTab] = useState<ApplicantStatusTab>('all');
  const [items, setItems] = useState<ApiApplicant[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setError(null);
      const res = await applicants(companyId, jobId, tab);
      setItems(res.items ?? []);
    } catch (e: any) {
      setError(e?.message ?? 'Could not load applicants.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [applicants, companyId, jobId, tab]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const renderRow = ({ item }: { item: ApiApplicant }) => {
    const p = item.applicant;
    const s = STATUS_LABEL[item.status] ?? { label: item.status, color: 'neutral' as const };
    return (
      <Pressable
        onPress={() => router.push({ pathname: '/company/applicant', params: { companyId, jobId, applicationId: item.applicationId } })}
        accessibilityRole="button"
        accessibilityLabel={`View ${p?.name ?? 'applicant'}`}
      >
        <Box flexDirection="row" alignItems="center" gap={3} paddingHorizontal={4} paddingVertical={3} borderBottomWidth={1} borderColor="border">
          <CircleAvatar size={48} name={p?.name ?? '?'} uri={p?.avatarUrl ?? undefined} />
          <Box flex={1} gap={0.5}>
            <Text variant="bodyStrong" numberOfLines={1}>{p?.name ?? 'Applicant'}</Text>
            {p?.currentRole || p?.headline ? <Text variant="caption" color="textMuted" numberOfLines={1}>{p?.currentRole ?? p?.headline}</Text> : null}
          </Box>
          <Box paddingHorizontal={2} paddingVertical={1} borderRadius="full" style={{ backgroundColor: theme.controlColors[s.color].soft.bg }}>
            <Text variant="caption" style={{ color: theme.controlColors[s.color].soft.fg }}>{s.label}</Text>
          </Box>
        </Box>
      </Pressable>
    );
  };

  return (
    <Box flex={1} backgroundColor="bg">
      <SafeAreaView style={{ flex: 1 }} edges={['top']}>
        <Box flexDirection="row" alignItems="center" justifyContent="space-between" paddingHorizontal={2} paddingVertical={1} borderBottomWidth={1} borderColor="border">
          <IconButton name="chevronLeft" accessibilityLabel="Back" variant="ghost" color="neutral" size={2} onPress={() => router.back()} />
          <Text variant="title">Applicants</Text>
          <Box width={40} />
        </Box>

        {/* Status tabs */}
        <Box borderBottomWidth={1} borderColor="border">
          <FlatList removeClippedSubviews={false}
            horizontal
            data={APPLICANT_TABS}
            keyExtractor={(t) => t.key}
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ paddingHorizontal: 16, gap: 20 }}
            renderItem={({ item }) => {
              const active = tab === item.key;
              return (
                <Pressable onPress={() => { setTab(item.key); setLoading(true); }} accessibilityRole="button" accessibilityState={{ selected: active }}>
                  <Box paddingVertical={3} borderBottomWidth={1} borderColor={active ? 'accent' : 'transparent'}>
                    <Text variant="label" color={active ? 'accent' : 'textMuted'}>{item.label}</Text>
                  </Box>
                </Pressable>
              );
            }}
          />
        </Box>

        <FlatList removeClippedSubviews={false}
          data={items}
          keyExtractor={(a) => a.applicationId}
          contentContainerStyle={items.length === 0 ? { flexGrow: 1 } : undefined}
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
                <Icon name="user" size="lg" color="textSubtle" />
                <Text variant="body" color="textMuted" style={{ textAlign: 'center' }}>No {tab === 'all' ? '' : `${tab} `}applicants yet.</Text>
              </Box>
            )
          }
        />
      </SafeAreaView>
    </Box>
  );
}
