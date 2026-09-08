/**
 * Job View — a single job's recruiter summary (Figma 7888:15562).
 * Applicant stat tiles (total/shortlisted/in-review/rejected) + a preview of recent
 * applicants, with entries into the full Applicants list and Interviews.
 *   GET /companies/:id/jobs/:jobId/summary
 */
import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useTheme } from '@shopify/restyle';
import { Box, Text, Icon, IconButton, Button } from '@hatch/ui';
import type { Theme } from '@hatch/ui';
import { CircleAvatar } from '@/components/home/CircleAvatar';
import { useRecruiting, jobStatusMeta, postedLabel, summaryStats, type ApiJobSummary, type ApiApplicant } from '@/lib/recruiting';

function StatTile({ label, value, color }: { label: string; value: number; color: 'neutral' | 'success' | 'warning' | 'error' }) {
  const theme = useTheme<Theme>();
  const soft = theme.controlColors[color].soft;
  return (
    <Box flex={1} borderRadius={5} padding={3} gap={1} style={{ backgroundColor: soft.bg, minWidth: 140 }}>
      <Text variant="display" style={{ color: soft.fg }}>{value}</Text>
      <Text variant="label" style={{ color: soft.fg }}>{label}</Text>
    </Box>
  );
}

function ApplicantRow({ a, onPress }: { a: ApiApplicant; onPress: () => void }) {
  const p = a.applicant;
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`View ${p?.name ?? 'applicant'}`}>
      <Box flexDirection="row" alignItems="center" gap={3} paddingVertical={3} borderBottomWidth={1} borderColor="border">
        <CircleAvatar size={44} name={p?.name ?? '?'} uri={p?.avatarUrl ?? undefined} />
        <Box flex={1} gap={0.5}>
          <Text variant="bodyStrong" numberOfLines={1}>{p?.name ?? 'Applicant'}</Text>
          {p?.currentRole || p?.headline ? <Text variant="caption" color="textMuted" numberOfLines={1}>{p?.currentRole ?? p?.headline}</Text> : null}
        </Box>
        <Icon name="chevronRight" size="sm" color="textSubtle" />
      </Box>
    </Pressable>
  );
}

export default function JobViewScreen() {
  const theme = useTheme<Theme>();
  const params = useLocalSearchParams<{ companyId: string; jobId: string }>();
  const companyId = String(params.companyId);
  const jobId = String(params.jobId);
  const { jobSummary } = useRecruiting();

  const [data, setData] = useState<ApiJobSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setError(null);
      setData(await jobSummary(companyId, jobId));
    } catch (e: any) {
      setError(e?.message ?? 'Could not load this job.');
    } finally {
      setLoading(false);
    }
  }, [jobSummary, companyId, jobId]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const openApplicants = () => router.push({ pathname: '/company/applicants', params: { companyId, jobId } });
  const openApplicant = (a: ApiApplicant) => router.push({ pathname: '/company/applicant', params: { companyId, jobId, applicationId: a.applicationId } });

  const job = data?.job;
  const meta = job ? jobStatusMeta(job.status, job.urgency) : null;

  return (
    <Box flex={1} backgroundColor="bg">
      <SafeAreaView style={{ flex: 1 }} edges={['top', 'bottom']}>
        <Box flexDirection="row" alignItems="center" justifyContent="space-between" paddingHorizontal={2} paddingVertical={1} borderBottomWidth={1} borderColor="border">
          <IconButton name="chevronLeft" accessibilityLabel="Back" variant="ghost" color="neutral" size={2} onPress={() => router.back()} />
          <Text variant="title">Job View</Text>
          <Box width={40} />
        </Box>

        {loading ? (
          <Box flex={1} alignItems="center" justifyContent="center"><ActivityIndicator color={theme.colors.accent} /></Box>
        ) : error || !data || !job ? (
          <Box flex={1} alignItems="center" justifyContent="center" gap={3} padding={6}>
            <Icon name="eyeOff" size="lg" color="textMuted" />
            <Text variant="body" color="textMuted" style={{ textAlign: 'center' }}>{error ?? 'Job not found.'}</Text>
            <Pressable onPress={load}><Text variant="label" color="accent">Try again</Text></Pressable>
          </Box>
        ) : (
          <>
            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ padding: 16, gap: 20 }}>
              {/* Title */}
              <Box gap={2}>
                <Text variant="heading">{job.roleTitle}</Text>
                <Box flexDirection="row" alignItems="center" gap={2}>
                  {meta ? (
                    <Box paddingHorizontal={2} paddingVertical={1} borderRadius="full" style={{ backgroundColor: theme.controlColors[meta.color].soft.bg }}>
                      <Text variant="caption" style={{ color: theme.controlColors[meta.color].soft.fg }}>{meta.label}</Text>
                    </Box>
                  ) : null}
                  <Text variant="caption" color="textMuted">{postedLabel(job.postedAt, job.createdAt)}</Text>
                </Box>
              </Box>

              {/* Stat tiles 2×2 */}
              <Box gap={3}>
                <Box flexDirection="row" gap={3}>
                  {summaryStats(data.counts).slice(0, 2).map((s) => <StatTile key={s.label} {...s} />)}
                </Box>
                <Box flexDirection="row" gap={3}>
                  {summaryStats(data.counts).slice(2, 4).map((s) => <StatTile key={s.label} {...s} />)}
                </Box>
              </Box>

              {/* Applicants preview */}
              <Box gap={1}>
                <Box flexDirection="row" alignItems="center" justifyContent="space-between">
                  <Text variant="bodyStrong">Applicants</Text>
                  {data.applicants.length > 0 ? (
                    <Pressable onPress={openApplicants} accessibilityRole="button"><Text variant="label" color="accent">View all</Text></Pressable>
                  ) : null}
                </Box>
                {data.applicants.length > 0 ? (
                  data.applicants.map((a) => <ApplicantRow key={a.applicationId} a={a} onPress={() => openApplicant(a)} />)
                ) : (
                  <Box alignItems="center" paddingVertical={8} gap={2}>
                    <Icon name="user" size="lg" color="textSubtle" />
                    <Text variant="body" color="textMuted">No applicants yet.</Text>
                  </Box>
                )}
              </Box>
            </ScrollView>

            {/* Footer actions */}
            <Box flexDirection="row" gap={3} paddingHorizontal={4} paddingVertical={3} borderTopWidth={1} borderColor="border">
              <Box flex={1}><Button variant="outline" color="neutral" size={3} onPress={openApplicants}>Review applicants</Button></Box>
              <Box flex={1}><Button variant="solid" color="accent" size={3} onPress={() => router.push({ pathname: '/company/interviews', params: { companyId } })}>Interviews</Button></Box>
            </Box>
          </>
        )}
      </SafeAreaView>
    </Box>
  );
}
