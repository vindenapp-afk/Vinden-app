/**
 * Applicant Detail — recruiter view of one application (Figma 7888:20633).
 * Applicant profile snapshot (about · skills · portfolio · experience · education · links)
 * with pipeline actions (shortlist / interview / offer / reject) + schedule interview.
 *   GET /applications/:id · PATCH /applications/:id/status
 *
 * Backend-blocked (flagged): the "Score Breakdown" (skill-match %) and résumé file aren't
 * in the application-detail DTO, so they're omitted rather than faked.
 */
import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useTheme } from '@shopify/restyle';
import { Box, Text, Icon, IconButton, Button, Tag } from '@hatch/ui';
import type { Theme } from '@hatch/ui';
import { CircleAvatar } from '@/components/home/CircleAvatar';
import { dateRange } from '@/lib/profile';
import { useRecruiting, interviewTimeLabel, type ApiApplicationDetail } from '@/lib/recruiting';

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <Box paddingHorizontal={4} paddingVertical={4} borderBottomWidth={1} borderColor="border" gap={3}>
      <Text variant="bodyStrong">{title}</Text>
      {children}
    </Box>
  );
}

export default function ApplicantDetailScreen() {
  const theme = useTheme<Theme>();
  const params = useLocalSearchParams<{ applicationId: string }>();
  const applicationId = String(params.applicationId);
  const { applicationDetail, setApplicationStatus } = useRecruiting();

  const [data, setData] = useState<ApiApplicationDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setError(null);
      setData(await applicationDetail(applicationId));
    } catch (e: any) {
      setError(e?.message ?? 'Could not load this applicant.');
    } finally {
      setLoading(false);
    }
  }, [applicationDetail, applicationId]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const move = (to: string, label: string) => {
    if (busy) return;
    setBusy(true);
    setData((d) => (d ? { ...d, status: to } : d));
    setApplicationStatus(applicationId, to)
      .catch(() => { load(); Alert.alert('Could not update', `Failed to ${label.toLowerCase()}.`); })
      .finally(() => setBusy(false));
  };

  const p = data?.profile;

  return (
    <Box flex={1} backgroundColor="bg">
      <SafeAreaView style={{ flex: 1 }} edges={['top', 'bottom']}>
        <Box flexDirection="row" alignItems="center" justifyContent="space-between" paddingHorizontal={2} paddingVertical={1} borderBottomWidth={1} borderColor="border">
          <IconButton name="chevronLeft" accessibilityLabel="Back" variant="ghost" color="neutral" size={2} onPress={() => router.back()} />
          <Text variant="title">Applicant</Text>
          <Box width={40} />
        </Box>

        {loading ? (
          <Box flex={1} alignItems="center" justifyContent="center"><ActivityIndicator color={theme.colors.accent} /></Box>
        ) : error || !data ? (
          <Box flex={1} alignItems="center" justifyContent="center" gap={3} padding={6}>
            <Icon name="eyeOff" size="lg" color="textMuted" />
            <Text variant="body" color="textMuted" style={{ textAlign: 'center' }}>{error ?? 'Applicant not found.'}</Text>
            <Pressable onPress={load}><Text variant="label" color="accent">Try again</Text></Pressable>
          </Box>
        ) : !p ? (
          <Box flex={1} alignItems="center" justifyContent="center" gap={2} padding={6}>
            <Icon name="user" size="lg" color="textSubtle" />
            <Text variant="body" color="textMuted">Profile unavailable (the account may have been deleted).</Text>
          </Box>
        ) : (
          <>
            <ScrollView showsVerticalScrollIndicator={false}>
              {/* Identity */}
              <Box padding={4} gap={2} borderBottomWidth={1} borderColor="border">
                <Box flexDirection="row" alignItems="center" gap={3}>
                  <CircleAvatar size={64} name={p.name ?? '?'} uri={p.avatarUrl ?? undefined} />
                  <Box flex={1} gap={1}>
                    <Text variant="heading" numberOfLines={1}>{p.name ?? 'Applicant'}</Text>
                    {p.headline ? <Text variant="body" color="text" style={{ fontSize: 14 }} numberOfLines={2}>{p.headline}</Text> : null}
                    <Box flexDirection="row" alignItems="center" gap={3}>
                      {p.location ? (
                        <Box flexDirection="row" alignItems="center" gap={1}>
                          <Icon name="location" size="sm" color="textMuted" />
                          <Text variant="caption" color="textMuted" numberOfLines={1}>{p.location}</Text>
                        </Box>
                      ) : null}
                      <Text variant="caption" color="textMuted">{p.connectionCount} connections</Text>
                    </Box>
                  </Box>
                </Box>
                <Text variant="caption" color="textSubtle">Applied for {data.job.roleTitle} · {new Date(data.appliedAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}</Text>
              </Box>

              {p.about ? (
                <Section title="About">
                  <Text variant="body" color="text" style={{ fontSize: 14, lineHeight: 21 }}>{p.about}</Text>
                </Section>
              ) : null}

              {data.interviews.length > 0 ? (
                <Section title="Interviews">
                  <Box gap={2}>
                    {data.interviews.map((iv) => (
                      <Box key={iv.id} flexDirection="row" alignItems="center" gap={2}>
                        <Icon name="calendar" size="sm" color="accent" />
                        <Text variant="body" style={{ fontSize: 14 }}>{interviewTimeLabel(iv.scheduledAt)} · {iv.mode === 'in_person' ? 'In person' : 'Online'}</Text>
                        <Text variant="caption" color="textMuted">· {iv.status}</Text>
                      </Box>
                    ))}
                  </Box>
                </Section>
              ) : null}

              {p.skills.length > 0 ? (
                <Section title="Skills & expertise">
                  <Box flexDirection="row" flexWrap="wrap" gap={2}>{p.skills.map((s) => <Tag key={s} size="md">{s}</Tag>)}</Box>
                </Section>
              ) : null}

              {p.portfolios.length > 0 ? (
                <Section title="Work & portfolio">
                  <Box gap={2}>
                    {p.portfolios.map((w) => (
                      <Pressable key={w.postId} onPress={() => router.push({ pathname: '/work/[id]', params: { id: w.postId } })} accessibilityRole="button">
                        <Box borderWidth={1} borderColor="border" borderRadius={4} padding={3} gap={1}>
                          <Text variant="bodyStrong" numberOfLines={1}>{w.title ?? 'Untitled work'}</Text>
                          {w.shortDescription ? <Text variant="caption" color="textMuted" numberOfLines={2}>{w.shortDescription}</Text> : null}
                        </Box>
                      </Pressable>
                    ))}
                  </Box>
                </Section>
              ) : null}

              {p.experiences.length > 0 ? (
                <Section title="Experience">
                  <Box gap={3}>
                    {p.experiences.map((e, i) => (
                      <Box key={i} gap={0.5}>
                        <Text variant="bodyStrong" numberOfLines={1}>{e.jobTitle}</Text>
                        <Text variant="caption" color="textMuted">{[e.company, dateRange(e.startDate, e.endDate, e.isCurrent)].filter(Boolean).join(' · ')}</Text>
                      </Box>
                    ))}
                  </Box>
                </Section>
              ) : null}

              {p.educations.length > 0 ? (
                <Section title="Education">
                  <Box gap={3}>
                    {p.educations.map((e, i) => (
                      <Box key={i} gap={0.5}>
                        <Text variant="bodyStrong" numberOfLines={1}>{e.institution}</Text>
                        <Text variant="caption" color="textMuted">{[e.degree, e.course, dateRange(e.startDate, e.endDate, false)].filter(Boolean).join(' · ')}</Text>
                      </Box>
                    ))}
                  </Box>
                </Section>
              ) : null}

              {p.socialLinks.length > 0 ? (
                <Section title="Links">
                  <Box gap={2}>
                    {p.socialLinks.map((l) => (
                      <Box key={l.platform} flexDirection="row" alignItems="center" gap={2}>
                        <Icon name="link" size="sm" color="accent" />
                        <Text variant="body" color="accent" style={{ fontSize: 14 }} numberOfLines={1}>{l.platform}</Text>
                      </Box>
                    ))}
                  </Box>
                </Section>
              ) : null}

              <Box height={16} />
            </ScrollView>

            {/* Pipeline actions */}
            <Box paddingHorizontal={4} paddingVertical={3} borderTopWidth={1} borderColor="border" gap={2}>
              <Box flexDirection="row" gap={2}>
                <Box flex={1}><Button variant="outline" color="error" size={2} disabled={busy} onPress={() => move('rejected', 'Reject')}>Reject</Button></Box>
                <Box flex={1}><Button variant="soft" color="success" size={2} disabled={busy} onPress={() => move('shortlisted', 'Shortlist')}>Shortlist</Button></Box>
                <Box flex={1}><Button variant="solid" color="accent" size={2} disabled={busy} onPress={() => router.push({ pathname: '/company/interview-schedule', params: { applicationId } })}>Interview</Button></Box>
              </Box>
            </Box>
          </>
        )}
      </SafeAreaView>
    </Box>
  );
}
