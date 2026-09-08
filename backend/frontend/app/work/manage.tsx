/**
 * Manage work — the author's console for one work. Owner-only (the endpoints 403
 * for anyone else), reached from the work detail's settings button.
 *   PUT    /works/:id/skills            — replace-set; also the input Vinden verifies against
 *   PUT    /works/:id/intents           — replace-set; removing an intent is how it closes
 *   PATCH  /works/:id/intents/:intentId — flip one intent open ⇄ filled
 *   GET    /works/:id/shares · DELETE /works/:id/share/:communityId
 *   GET    /works/:id/analytics         — per-work dashboard
 *
 * Skills and intents save as whole sets, so the screen edits a local draft and
 * pushes it on "Save" rather than firing a request per tag.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';
import { useTheme } from '@shopify/restyle';
import { Box, Text, Button, Icon, IconButton, Tag, TextField } from '@hatch/ui';
import type { Theme } from '@hatch/ui';
import {
  useWorks,
  formatWorkCount,
  WORK_INTENT_TYPES,
  WORK_INTENT_LABELS,
  type WorkIntentType,
  type WorkAnalytics,
  type WorkShare,
} from '@/lib/works';

const MAX_SKILLS = 10; // MAX_WORK_SKILLS
const MAX_SKILL_LEN = 60; // WORK_SKILL_MAX_LEN

type IntentDraft = { intentType: WorkIntentType; detail: string; id?: string; status?: string };

function Section({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <Box paddingHorizontal={4} paddingVertical={4} borderBottomWidth={1} borderColor="border" gap={3}>
      <Box gap={1}>
        <Text variant="bodyStrong">{title}</Text>
        {hint ? <Text variant="caption" color="textMuted">{hint}</Text> : null}
      </Box>
      {children}
    </Box>
  );
}

function StatTile({ label, value }: { label: string; value: string }) {
  return (
    <Box flex={1} gap={1} padding={3} borderWidth={1} borderColor="border" borderRadius={4} backgroundColor="surface">
      <Text variant="heading">{value}</Text>
      <Text variant="caption" color="textMuted" numberOfLines={2}>{label}</Text>
    </Box>
  );
}

export default function ManageWorkScreen() {
  const theme = useTheme<Theme>();
  const { id } = useLocalSearchParams<{ id: string }>();
  const postId = String(id);
  const { getWork, putSkills, putIntents, setIntentStatus, listShares, unshare, workAnalytics } = useWorks();

  const [loading, setLoading] = useState(true);
  const [title, setTitle] = useState('');
  const [skills, setSkills] = useState<string[]>([]);
  const [skillDraft, setSkillDraft] = useState('');
  const [intents, setIntents] = useState<IntentDraft[]>([]);
  const [shares, setShares] = useState<WorkShare[]>([]);
  const [analytics, setAnalytics] = useState<WorkAnalytics | null>(null);
  const [savingSkills, setSavingSkills] = useState(false);
  const [savingIntents, setSavingIntents] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setError(null);
      const work = await getWork(postId);
      setTitle(work.title);
      setSkills(work.skills ?? []);
      setIntents(
        (work.intents ?? []).map((i) => ({
          intentType: i.intentType as WorkIntentType,
          detail: i.detail ?? '',
          id: i.id,
          status: i.status,
        })),
      );
      // Shares and analytics are owner-only; a 403 here means "not your work".
      const [s, a] = await Promise.all([
        listShares(postId).catch(() => ({ shares: [] as WorkShare[] })),
        workAnalytics(postId).catch(() => null),
      ]);
      setShares(s.shares ?? []);
      setAnalytics(a);
    } catch (e: any) {
      setError(e?.message ?? 'Could not load this work.');
    } finally {
      setLoading(false);
    }
  }, [getWork, listShares, workAnalytics, postId]);

  useEffect(() => {
    load();
  }, [load]);

  // ---- Skills --------------------------------------------------------------
  const addSkill = () => {
    const s = skillDraft.trim().toLowerCase();
    if (!s) return;
    if (skills.includes(s)) return setSkillDraft('');
    if (skills.length >= MAX_SKILLS) {
      Alert.alert('Limit reached', `A work can list up to ${MAX_SKILLS} skills.`);
      return;
    }
    setSkills((x) => [...x, s.slice(0, MAX_SKILL_LEN)]);
    setSkillDraft('');
  };

  const saveSkills = async () => {
    setSavingSkills(true);
    try {
      await putSkills(postId, skills);
      Alert.alert('Skills saved', 'Vinden will re-check these against your linked artifacts.');
    } catch (e: any) {
      Alert.alert('Could not save skills', e?.message ?? 'Please try again.');
    } finally {
      setSavingSkills(false);
    }
  };

  // ---- Intents -------------------------------------------------------------
  const toggleIntent = (t: WorkIntentType) => {
    setIntents((prev) =>
      prev.some((i) => i.intentType === t)
        ? prev.filter((i) => i.intentType !== t)
        : [...prev, { intentType: t, detail: '' }],
    );
  };

  const saveIntents = async () => {
    setSavingIntents(true);
    try {
      await putIntents(
        postId,
        intents.map((i) => ({ intentType: i.intentType, detail: i.detail.trim() || undefined })),
      );
      await load(); // re-read: the server assigns ids/status to the new set
      Alert.alert('Intents saved', 'People browsing your work will see what you are looking for.');
    } catch (e: any) {
      Alert.alert('Could not save intents', e?.message ?? 'Please try again.');
    } finally {
      setSavingIntents(false);
    }
  };

  /** Open ⇄ filled on a saved intent — a single PATCH, no set replacement. */
  const flipStatus = async (intent: IntentDraft) => {
    if (!intent.id) return;
    const next = intent.status === 'filled' ? 'open' : 'filled';
    setIntents((prev) => prev.map((i) => (i.id === intent.id ? { ...i, status: next } : i)));
    try {
      await setIntentStatus(postId, intent.id, next);
    } catch (e: any) {
      setIntents((prev) => prev.map((i) => (i.id === intent.id ? { ...i, status: intent.status } : i)));
      Alert.alert('Could not update', e?.message ?? 'Please try again.');
    }
  };

  // ---- Shares --------------------------------------------------------------
  const removeShare = (share: WorkShare) => {
    Alert.alert('Remove from community?', `This work will no longer appear in ${share.communityName ?? 'that community'}.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: () => {
          const snapshot = shares;
          setShares((x) => x.filter((s) => s.communityId !== share.communityId));
          unshare(postId, share.communityId).catch((e: any) => {
            setShares(snapshot);
            Alert.alert('Could not remove', e?.message ?? 'Please try again.');
          });
        },
      },
    ]);
  };

  return (
    <Box flex={1} backgroundColor="bg">
      <SafeAreaView style={{ flex: 1 }} edges={['top']}>
        <Box flexDirection="row" alignItems="center" justifyContent="space-between" paddingHorizontal={2} paddingVertical={1} borderBottomWidth={1} borderColor="border">
          <IconButton name="chevronLeft" accessibilityLabel="Back" variant="ghost" color="neutral" size={2} onPress={() => router.back()} />
          <Text variant="title" numberOfLines={1} style={{ flex: 1, textAlign: 'center' }}>Manage work</Text>
          <Box width={40} />
        </Box>

        {loading ? (
          <Box flex={1} alignItems="center" justifyContent="center">
            <ActivityIndicator color={theme.colors.accent} />
          </Box>
        ) : error ? (
          <Box flex={1} alignItems="center" justifyContent="center" gap={3} padding={6}>
            <Icon name="eyeOff" size="lg" color="textMuted" />
            <Text variant="body" color="textMuted" style={{ textAlign: 'center' }}>{error}</Text>
            <Button variant="soft" color="accent" size={2} onPress={load}>Try again</Button>
          </Box>
        ) : (
          <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
            <Box flexDirection="row" alignItems="center" gap={3} paddingHorizontal={4} paddingTop={3}>
              <Box flex={1}>
                <Text variant="caption" color="textMuted">Work</Text>
                <Text variant="bodyStrong" numberOfLines={2}>{title}</Text>
              </Box>
              <Button
                variant="outline"
                color="neutral"
                size={1}
                onPress={() => router.push({ pathname: '/work/new', params: { editId: postId } })}
              >
                Edit details
              </Button>
            </Box>

            {/* Skills */}
            <Section
              title="Skills"
              hint={`Up to ${MAX_SKILLS}. These are what Vinden verifies against your linked code, docs and decks.`}
            >
              {skills.length > 0 ? (
                <Box flexDirection="row" flexWrap="wrap" gap={2}>
                  {skills.map((s) => (
                    <Tag key={s} size="md" selected onPress={() => setSkills((x) => x.filter((i) => i !== s))}>
                      {`${s}  ✕`}
                    </Tag>
                  ))}
                </Box>
              ) : (
                <Text variant="caption" color="textSubtle">No skills listed yet.</Text>
              )}
              <Box flexDirection="row" alignItems="flex-end" gap={2}>
                <Box flex={1}>
                  <TextField
                    placeholder="e.g. typescript"
                    value={skillDraft}
                    onChangeText={setSkillDraft}
                    maxLength={MAX_SKILL_LEN}
                    autoCapitalize="none"
                    onSubmitEditing={addSkill}
                    accessibilityLabel="Add a skill"
                  />
                </Box>
                <Button variant="soft" color="accent" size={2} disabled={!skillDraft.trim()} onPress={addSkill}>Add</Button>
              </Box>
              <Button variant="solid" color="accent" size={2} disabled={savingSkills} onPress={saveSkills}>
                {savingSkills ? 'Saving…' : 'Save skills'}
              </Button>
            </Section>

            {/* Intents */}
            <Section title="What are you looking for?" hint="Pick any that apply. Removing one closes it.">
              <Box flexDirection="row" flexWrap="wrap" gap={2}>
                {WORK_INTENT_TYPES.map((t) => {
                  const selected = intents.some((i) => i.intentType === t);
                  return (
                    <Tag key={t} size="sm" selected={selected} onPress={() => toggleIntent(t)}>
                      {WORK_INTENT_LABELS[t]}
                    </Tag>
                  );
                })}
              </Box>

              {intents.length > 0 ? (
                <Box gap={3} paddingTop={1}>
                  {intents.map((i) => (
                    <Box key={i.intentType} gap={1}>
                      <Box flexDirection="row" alignItems="center" justifyContent="space-between">
                        <Text variant="label" color="text">{WORK_INTENT_LABELS[i.intentType]}</Text>
                        {i.id ? (
                          <Pressable onPress={() => flipStatus(i)} hitSlop={6} accessibilityRole="button">
                            <Text variant="label" color={i.status === 'filled' ? 'textMuted' : 'accent'}>
                              {i.status === 'filled' ? 'Filled — reopen' : 'Mark filled'}
                            </Text>
                          </Pressable>
                        ) : null}
                      </Box>
                      <TextField
                        placeholder="Add detail (optional)"
                        value={i.detail}
                        onChangeText={(v) =>
                          setIntents((prev) => prev.map((x) => (x.intentType === i.intentType ? { ...x, detail: v } : x)))
                        }
                        maxLength={120}
                        accessibilityLabel={`${WORK_INTENT_LABELS[i.intentType]} detail`}
                      />
                    </Box>
                  ))}
                </Box>
              ) : null}

              <Button variant="solid" color="accent" size={2} disabled={savingIntents} onPress={saveIntents}>
                {savingIntents ? 'Saving…' : 'Save intents'}
              </Button>
            </Section>

            {/* Shares */}
            <Section title="Shared to communities">
              {shares.length === 0 ? (
                <Text variant="caption" color="textSubtle">Not shared to any community yet.</Text>
              ) : (
                <Box gap={2}>
                  {shares.map((s) => (
                    <Box key={s.communityId} flexDirection="row" alignItems="center" gap={2}>
                      <Icon name="user" size="sm" color="accent" />
                      <Pressable
                        style={{ flex: 1 }}
                        onPress={() => router.push({ pathname: '/community/[id]', params: { id: s.communityId } })}
                        accessibilityRole="button"
                      >
                        <Text variant="body" color="text" numberOfLines={1} style={{ fontSize: 14 }}>
                          {s.communityName ?? 'Community'}
                        </Text>
                      </Pressable>
                      <Button variant="soft" color="error" size={1} onPress={() => removeShare(s)}>Remove</Button>
                    </Box>
                  ))}
                </Box>
              )}
            </Section>

            {/* Analytics */}
            <Section title="Performance" hint="Unique and recruiter views update once a day.">
              {!analytics ? (
                <Text variant="caption" color="textSubtle">No analytics yet.</Text>
              ) : (
                <Box gap={3}>
                  <Box flexDirection="row" gap={2}>
                    <StatTile label="Views" value={formatWorkCount(analytics.totals.views)} />
                    <StatTile label="Unique viewers" value={formatWorkCount(analytics.totals.uniqueViews)} />
                    <StatTile label="Recruiter views" value={formatWorkCount(analytics.totals.recruiterViews)} />
                  </Box>
                  <Box flexDirection="row" gap={2}>
                    <StatTile label="Vouches" value={formatWorkCount(analytics.totals.vouchCount)} />
                    <StatTile label="Comments" value={formatWorkCount(analytics.totals.commentCount)} />
                    <StatTile label="Link clicks" value={formatWorkCount(analytics.totals.linkClicks)} />
                  </Box>

                  {analytics.totals.vouchesBySkill.length > 0 ? (
                    <Box gap={2}>
                      <Text variant="label" color="textMuted">Vouches by skill</Text>
                      {analytics.totals.vouchesBySkill.map((v) => (
                        <Box key={v.skill} flexDirection="row" alignItems="center" justifyContent="space-between">
                          <Text variant="body" style={{ fontSize: 14 }}>{v.skill}</Text>
                          <Text variant="label" color="accent">{v.count}</Text>
                        </Box>
                      ))}
                    </Box>
                  ) : null}

                  {analytics.daily.length > 0 ? (
                    <Box gap={2}>
                      <Text variant="label" color="textMuted">Last {analytics.daily.length} days</Text>
                      {analytics.daily.slice(0, 7).map((d) => (
                        <Box key={d.statDate} flexDirection="row" alignItems="center" justifyContent="space-between">
                          <Text variant="caption" color="textMuted">
                            {new Date(d.statDate).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}
                          </Text>
                          <Text variant="caption" color="text">
                            {d.views} views · {d.vouchesGained} vouches
                          </Text>
                        </Box>
                      ))}
                    </Box>
                  ) : null}
                </Box>
              )}
            </Section>

            <Box height={32} />
          </ScrollView>
        )}
      </SafeAreaView>
    </Box>
  );
}
