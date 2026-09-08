/**
 * Job Panel — a company's jobs for recruiters (Figma 8224:44855, "Job Dashboard").
 * Tabs (All/Active/Draft/Closed/Paused) + a time window, over job cards with applicant
 * counts, status, and manage actions (view applicants · edit · pause/close/reopen · delete).
 *   GET /companies/:id/jobs/panel · POST …/status · DELETE …/:jobId
 *
 * Note: the panel DTO doesn't carry location/salary (backend gap) — cards show role,
 * applicant count, status, and posted date.
 */
import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Pressable, RefreshControl } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useTheme } from '@shopify/restyle';
import { Box, Text, Icon, IconButton, Button } from '@hatch/ui';
import type { Theme } from '@hatch/ui';
import { CircleAvatar } from '@/components/home/CircleAvatar';
import {
  useRecruiting,
  jobStatusMeta,
  postedLabel,
  PANEL_TABS,
  PANEL_WINDOWS,
  type ApiPanelJob,
  type PanelTab,
  type PanelWindow,
} from '@/lib/recruiting';

export default function JobPanelScreen() {
  const theme = useTheme<Theme>();
  const params = useLocalSearchParams<{ companyId: string }>();
  const companyId = String(params.companyId);
  const { jobPanel, setJobStatus, removeJob } = useRecruiting();

  const [tab, setTab] = useState<PanelTab>('all');
  const [window, setWindow] = useState<PanelWindow>('all');
  const [items, setItems] = useState<ApiPanelJob[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setError(null);
      const res = await jobPanel(companyId, tab, window);
      setItems(res.items ?? []);
    } catch (e: any) {
      setError(e?.message ?? 'Could not load jobs.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [jobPanel, companyId, tab, window]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const onDelete = (job: ApiPanelJob) => {
    Alert.alert('Delete job', `Delete “${job.roleTitle}”? This can't be undone.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          setItems((prev) => prev.filter((j) => j.jobId !== job.jobId));
          removeJob(companyId, job.jobId).catch(() => load());
        },
      },
    ]);
  };

  const onManage = (job: ApiPanelJob) => {
    const actions: { text: string; to?: 'active' | 'paused' | 'closed' }[] =
      job.status === 'active'
        ? [{ text: 'Pause hiring', to: 'paused' }, { text: 'Close job', to: 'closed' }]
        : job.status === 'paused'
          ? [{ text: 'Resume hiring', to: 'active' }, { text: 'Close job', to: 'closed' }]
          : job.status === 'closed'
            ? [{ text: 'Reopen job', to: 'active' }]
            : [{ text: 'Publish job', to: 'active' }];
    Alert.alert(job.roleTitle, undefined, [
      ...actions.map((a) => ({
        text: a.text,
        onPress: () => {
          if (a.to) {
            setItems((prev) => prev.map((j) => (j.jobId === job.jobId ? { ...j, status: a.to! } : j)));
            setJobStatus(companyId, job.jobId, a.to).catch(() => load());
          }
        },
      })),
      { text: 'Delete job', style: 'destructive' as const, onPress: () => onDelete(job) },
      { text: 'Cancel', style: 'cancel' as const },
    ]);
  };

  const renderJob = ({ item }: { item: ApiPanelJob }) => {
    const meta = jobStatusMeta(item.status, item.urgency);
    const isDraft = item.status === 'draft';
    return (
      <Box borderWidth={1} borderColor="border" borderRadius={6} backgroundColor="surface" padding={4} gap={3} marginHorizontal={4} marginBottom={3}>
        <Box flexDirection="row" alignItems="flex-start" justifyContent="space-between" gap={2}>
          <Box flex={1} gap={1}>
            <Text variant="bodyStrong" numberOfLines={2}>{item.roleTitle}</Text>
            <Box flexDirection="row" alignItems="center" gap={2}>
              <Box flexDirection="row" alignItems="center" gap={1}>
                <Icon name="user" size="sm" color="textMuted" />
                <Text variant="label" color="textMuted">{item.applicantCount} applicant{item.applicantCount === 1 ? '' : 's'}</Text>
              </Box>
            </Box>
          </Box>
          <Box paddingHorizontal={2} paddingVertical={1} borderRadius="full" style={{ backgroundColor: theme.controlColors[meta.color].soft.bg }}>
            <Text variant="caption" style={{ color: theme.controlColors[meta.color].soft.fg }}>{meta.label}</Text>
          </Box>
        </Box>

        {item.hiringContact ? (
          <Box flexDirection="row" alignItems="center" gap={2}>
            <CircleAvatar size={24} name={item.hiringContact.name ?? '?'} uri={item.hiringContact.avatarUrl ?? undefined} />
            <Text variant="caption" color="textMuted" numberOfLines={1}>Hiring: {item.hiringContact.name ?? 'You'}</Text>
          </Box>
        ) : null}

        <Box flexDirection="row" alignItems="center" justifyContent="space-between">
          <Text variant="caption" color="textSubtle">{postedLabel(item.postedAt, item.createdAt)}</Text>
          <Box flexDirection="row" alignItems="center" gap={2}>
            {isDraft ? (
              <>
                <Button variant="soft" color="error" size={1} onPress={() => onDelete(item)}>Delete</Button>
                <Button variant="soft" color="neutral" size={1} onPress={() => router.push({ pathname: '/company/job-new', params: { companyId, jobId: item.jobId } })}>Edit</Button>
              </>
            ) : (
              <>
                <IconButton name="more" accessibilityLabel="Manage job" variant="soft" color="neutral" size={1} onPress={() => onManage(item)} />
                <Button variant="solid" color="accent" size={1} onPress={() => router.push({ pathname: '/company/job', params: { companyId, jobId: item.jobId } })}>View</Button>
              </>
            )}
          </Box>
        </Box>
      </Box>
    );
  };

  return (
    <Box flex={1} backgroundColor="bg">
      <SafeAreaView style={{ flex: 1 }} edges={['top']}>
        {/* Header */}
        <Box flexDirection="row" alignItems="center" justifyContent="space-between" paddingHorizontal={2} paddingVertical={1} borderBottomWidth={1} borderColor="border">
          <IconButton name="close" accessibilityLabel="Back" variant="ghost" color="neutral" size={2} onPress={() => router.back()} />
          <Text variant="title">Job Panel</Text>
          <IconButton name="plus" accessibilityLabel="Post a job" variant="ghost" color="accent" size={2} onPress={() => router.push({ pathname: '/company/job-new', params: { companyId } })} />
        </Box>

        {/* Status tabs */}
        <Box borderBottomWidth={1} borderColor="border">
          <FlatList removeClippedSubviews={false}
            horizontal
            data={PANEL_TABS}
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

        {/* Time window chips */}
        <Box paddingVertical={2} borderBottomWidth={1} borderColor="border">
          <FlatList removeClippedSubviews={false}
            horizontal
            data={PANEL_WINDOWS}
            keyExtractor={(w) => w.key}
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ paddingHorizontal: 16, gap: 8 }}
            renderItem={({ item }) => {
              const active = window === item.key;
              return (
                <Pressable onPress={() => { setWindow(item.key); setLoading(true); }} accessibilityRole="button" accessibilityState={{ selected: active }}>
                  <Box borderWidth={1} borderRadius="full" paddingHorizontal={3} paddingVertical={1} backgroundColor={active ? 'accent' : 'surface'} borderColor={active ? 'accent' : 'border'}>
                    <Text variant="label" color={active ? 'onAccent' : 'textMuted'}>{item.label}</Text>
                  </Box>
                </Pressable>
              );
            }}
          />
        </Box>

        <FlatList removeClippedSubviews={false}
          data={items}
          keyExtractor={(j) => j.jobId}
          contentContainerStyle={items.length === 0 ? { flexGrow: 1 } : { paddingTop: 12 }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} tintColor={theme.colors.accent} />}
          renderItem={renderJob}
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
                <Icon name="tag" size="lg" color="textSubtle" />
                <Text variant="title" style={{ textAlign: 'center' }}>No jobs {tab === 'all' ? 'yet' : `in ${tab}`}</Text>
                <Text variant="body" color="textMuted" style={{ textAlign: 'center' }}>Post a role to start receiving applicants.</Text>
                <Button variant="solid" color="accent" size={2} onPress={() => router.push({ pathname: '/company/job-new', params: { companyId } })}>Post a job</Button>
              </Box>
            )
          }
        />
      </SafeAreaView>
    </Box>
  );
}
