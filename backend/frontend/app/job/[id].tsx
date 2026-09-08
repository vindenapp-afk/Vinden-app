/**
 * Job detail — "Job View" (Figma 7675:52128).
 * Company + role, location · type · salary, recruiter/posting signals, work-mode & visa,
 * required skills, hiring contact, "About the job" description, and pinned Save + Apply actions.
 *   GET /jobs/:id · POST /jobs/:id/save · /jobs/:id/apply
 */
import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, Share } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useLocalSearchParams, useFocusEffect } from 'expo-router';
import { useTheme } from '@shopify/restyle';
import { Box, Text, Button, Icon, IconButton, Tag } from '@hatch/ui';
import type { Theme } from '@hatch/ui';
import { ScrollView } from 'react-native';
import { CircleAvatar } from '@/components/home/CircleAvatar';
import { useJobs, mapJobDetail, isResumeRequired, type JobDetailVM } from '@/lib/jobs';

/** Applying is gated on a profile résumé; send the user to upload one rather than showing a code. */
function promptForResume() {
  Alert.alert('Résumé required', 'Employers need your résumé before you can apply. Upload one in Job Preferences.', [
    { text: 'Not now', style: 'cancel' },
    { text: 'Upload résumé', onPress: () => router.push('/job/preferences') },
  ]);
}

function FactRow({ label, value }: { label: string; value: string }) {
  return (
    <Box flexDirection="row" alignItems="center" justifyContent="space-between" paddingVertical={2} borderBottomWidth={1} borderColor="border">
      <Text variant="label" color="textMuted">{label}</Text>
      <Text variant="label" color="text" numberOfLines={1} style={{ flexShrink: 1, textAlign: 'right' }}>{value}</Text>
    </Box>
  );
}

export default function JobDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const jid = String(id);
  const theme = useTheme<Theme>();
  const { getJob, save, apply } = useJobs();

  const [job, setJob] = useState<JobDetailVM | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [applying, setApplying] = useState(false);

  const load = useCallback(async () => {
    try {
      setError(null);
      setJob(mapJobDetail(await getJob(jid)));
    } catch (e: any) {
      setError(e?.message ?? 'Could not load this job.');
    } finally {
      setLoading(false);
    }
  }, [getJob, jid]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const onSave = () => {
    if (!job) return;
    const was = job.isSaved;
    setJob({ ...job, isSaved: !was });
    save(jid)
      .then(() => load())
      .catch((e: any) => {
        setJob((p) => (p ? { ...p, isSaved: was } : p));
        Alert.alert('Could not save', e?.message ?? 'Please try again.');
      });
  };
  const onApply = () => {
    if (!job || job.hasApplied || applying) return;
    setApplying(true);
    apply(jid)
      .then(() => {
        load();
        setTimeout(() => Alert.alert('Applied', 'Your application has been sent.'), 200);
      })
      .catch((e: any) => {
        if (isResumeRequired(e)) promptForResume();
        else Alert.alert('Could not apply', e?.message ?? 'Please try again.');
      })
      .finally(() => setApplying(false));
  };
  const onShare = () => {
    Share.share({ message: `${job?.roleTitle ?? 'This job'} at ${job?.companyName ?? ''} — on Hatch` }).catch(() => {});
  };

  const accent = job ? theme.controlColors[job.accent] : null;
  const meta = job ? [job.locationLabel, job.employmentLabel, job.salaryLabel].filter(Boolean).join('  ·  ') : '';

  return (
    <Box flex={1} backgroundColor="bg">
      <SafeAreaView style={{ flex: 1 }} edges={['top']}>
        {/* Top bar */}
        <Box flexDirection="row" alignItems="center" justifyContent="space-between" paddingHorizontal={2} paddingVertical={1} borderBottomWidth={1} borderColor="border">
          <IconButton name="chevronLeft" accessibilityLabel="Back" variant="ghost" color="neutral" size={2} onPress={() => router.back()} />
          <Text variant="title" numberOfLines={1} style={{ flex: 1, textAlign: 'center' }}>{job?.roleTitle ?? 'Job'}</Text>
          <IconButton name="share" accessibilityLabel="Share job" variant="ghost" color="neutral" size={2} onPress={onShare} />
        </Box>

        {loading ? (
          <Box flex={1} alignItems="center" justifyContent="center"><ActivityIndicator color={theme.colors.accent} /></Box>
        ) : error || !job ? (
          <Box flex={1} alignItems="center" justifyContent="center" gap={3} padding={6}>
            <Icon name="tag" size="lg" color="textMuted" />
            <Text variant="body" color="textMuted" style={{ textAlign: 'center' }}>{error ?? 'This job is unavailable.'}</Text>
            <Button variant="soft" color="accent" size={2} onPress={load}>Try again</Button>
          </Box>
        ) : (
          <>
            <ScrollView showsVerticalScrollIndicator={false}>
              <Box padding={4} gap={4}>
                {/* Company + role */}
                <Pressable
                  onPress={() => router.push({ pathname: '/company/[id]', params: { id: job.companyId } })}
                  accessibilityRole="button"
                  accessibilityLabel={`View ${job.companyName}`}
                >
                  <Box flexDirection="row" alignItems="center" gap={3}>
                    <Box width={64} height={64} borderRadius={4} borderWidth={1} borderColor="border" overflow="hidden" alignItems="center" justifyContent="center" style={{ backgroundColor: accent!.soft.bg }}>
                      {job.companyLogo ? (
                        <CircleAvatar size={64} name={job.companyName} uri={job.companyLogo} />
                      ) : (
                        <Text variant="heading" style={{ color: accent!.soft.fg }}>{job.companyName.charAt(0)}</Text>
                      )}
                    </Box>
                    <Box flex={1}>
                      <Text variant="bodyStrong" numberOfLines={1}>{job.companyName}</Text>
                      {job.companyTagline ? <Text variant="caption" color="textMuted" numberOfLines={1}>{job.companyTagline}</Text> : null}
                    </Box>
                    <Icon name="chevronRight" size="sm" color="textSubtle" />
                  </Box>
                </Pressable>

                <Box gap={2}>
                  <Text variant="heading">{job.roleTitle}</Text>
                  {meta ? <Text variant="label" color="text">{meta}</Text> : null}
                  <Box flexDirection="row" alignItems="center" gap={2} flexWrap="wrap">
                    {job.urgent ? (
                      <Box borderRadius="full" paddingHorizontal={2} paddingVertical={1} backgroundColor="accentSubtle">
                        <Text variant="caption" color="accentText">Hiring urgently</Text>
                      </Box>
                    ) : null}
                    {job.recruiterActive ? (
                      <Box flexDirection="row" alignItems="center" gap={1}>
                        <Box width={6} height={6} borderRadius="full" backgroundColor="success" />
                        <Text variant="caption" color="textMuted">Recruiter active</Text>
                      </Box>
                    ) : null}
                    <Text variant="caption" color="textSubtle">{job.postedLabel}</Text>
                  </Box>
                </Box>

                {/* Facts */}
                <Box>
                  {job.locationLabel ? <FactRow label="Location" value={job.locationLabel} /> : null}
                  <FactRow label="Work mode" value={job.workModeLabel} />
                  <FactRow label="Visa sponsorship" value={job.visaSponsorship ? 'Available' : 'Not available'} />
                </Box>

                {/* Skills */}
                {job.skills.length > 0 ? (
                  <Box gap={2}>
                    <Text variant="bodyStrong">Skills</Text>
                    <Box flexDirection="row" alignItems="center" gap={2} flexWrap="wrap">
                      {job.skills.map((s) => (
                        <Tag key={s} size="sm" selected={job.matchedSkills.includes(s)}>{s}</Tag>
                      ))}
                    </Box>
                  </Box>
                ) : null}

                {/* Hiring contact */}
                {job.hiringContactName ? (
                  <Box gap={2}>
                    <Text variant="bodyStrong">Hiring contact</Text>
                    <Box flexDirection="row" alignItems="center" gap={3}>
                      <CircleAvatar size={40} name={job.hiringContactName} uri={job.hiringContactAvatar} />
                      <Box flex={1}>
                        <Text variant="bodyStrong" numberOfLines={1}>{job.hiringContactName}</Text>
                        {job.hiringContactRole ? <Text variant="caption" color="textMuted" numberOfLines={1}>{job.hiringContactRole}</Text> : null}
                      </Box>
                    </Box>
                  </Box>
                ) : null}

                {/* Description */}
                {job.description ? (
                  <Box gap={2}>
                    <Text variant="bodyStrong">About the job</Text>
                    <Text variant="body" color="text" style={{ fontSize: 14, lineHeight: 20 }}>{job.description}</Text>
                  </Box>
                ) : null}

                <Box height={16} />
              </Box>
            </ScrollView>

            {/* Pinned actions */}
            <Box paddingHorizontal={4} paddingTop={3} borderTopWidth={1} borderColor="border" backgroundColor="bg">
              <SafeAreaView edges={['bottom']}>
                <Box flexDirection="row" alignItems="center" gap={2} paddingBottom={3}>
                  <Box flex={1}>
                    <Button
                      variant="soft"
                      color={job.isSaved ? 'accent' : 'neutral'}
                      size={3}
                      leading={<Icon name="bookmark" size="sm" color={job.isSaved ? 'accent' : 'text'} />}
                      onPress={onSave}
                    >
                      {job.isSaved ? 'Saved' : 'Save'}
                    </Button>
                  </Box>
                  <Box flex={1}>
                    <Button variant={job.hasApplied ? 'soft' : 'solid'} color={job.hasApplied ? 'neutral' : 'accent'} size={3} loading={applying} disabled={job.hasApplied} onPress={onApply}>
                      {job.hasApplied ? 'Applied' : 'Apply'}
                    </Button>
                  </Box>
                </Box>
              </SafeAreaView>
            </Box>
          </>
        )}
      </SafeAreaView>
    </Box>
  );
}
