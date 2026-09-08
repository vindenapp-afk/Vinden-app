/**
 * Work detail — "Viewing Other's Work" (Figma 5146:1390).
 * Author + title + type·date, summary, cover (placeholder), content blocks, project links,
 * skills, intents, and vouch/view/comment counts, with a pinned Vouch bar + save/share.
 *   GET /portfolios/:id · POST /works/:id/view · POST /works/:id/vouches (via VouchSheet)
 *
 * A work is only public once verification passes. Reaching an unverified work
 * therefore means you are its author (everyone else 404s), so this screen shows
 * the author the publish gate — why it isn't live and how to fix it — and hides
 * the vouch bar, which nobody could use on an invisible work anyway.
 */
import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, Linking, Pressable, ScrollView, Share } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useLocalSearchParams, useFocusEffect } from 'expo-router';
import { useTheme } from '@shopify/restyle';
import { Box, Text, Button, Icon, IconButton, Tag } from '@hatch/ui';
import type { Theme } from '@hatch/ui';
import { CircleAvatar } from '@/components/home/CircleAvatar';
import { VouchSheet } from '@/components/work/VouchSheet';
import { ShareToCommunitySheet } from '@/components/work/ShareToCommunitySheet';
import { useWorks, mapWorkDetail, formatWorkCount, publishGateCopy, type WorkDetailVM, type WorkLinkType, type VerificationReport } from '@/lib/works';

/** Map a link label back to the `linkType` enum the click endpoint expects. */
const LINK_TYPES: Record<string, WorkLinkType> = { GitHub: 'github', Figma: 'figma', YouTube: 'youtube' };

export default function WorkDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const wid = String(id);
  const theme = useTheme<Theme>();
  const { getWork, recordView, recordLinkClick, toggleSave, getMe, requestVerification, getVerification } = useWorks();

  const [work, setWork] = useState<WorkDetailVM | null>(null);
  const [isOwn, setIsOwn] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [vouchOpen, setVouchOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [verification, setVerification] = useState<VerificationReport | null>(null);
  const [verifying, setVerifying] = useState(false);

  const load = useCallback(async () => {
    try {
      setError(null);
      const [d, mine] = await Promise.all([
        getWork(wid),
        getMe().catch(() => ({}) as { id?: string }),
      ]);
      setWork(mapWorkDetail(d));
      setIsOwn(!!mine.id && d.author?.id === mine.id);
      getVerification(wid).then(setVerification).catch(() => setVerification(null));
    } catch (e: any) {
      setError(e?.message ?? 'Could not load this work.');
    } finally {
      setLoading(false);
    }
  }, [getWork, getMe, wid]);

  useFocusEffect(
    useCallback(() => {
      load();
      recordView(wid, 'direct').catch(() => {});
    }, [load, recordView, wid]),
  );

  // Non-null only for the author of a work that hasn't cleared the publish gate
  // — and the author is the only one who can reach such a work at all.
  const gate = isOwn ? publishGateCopy(verification) : null;
  const isLive = !gate && !work?.awaitingVerification;

  const onSave = () => {
    if (!work) return;
    const was = work.isSaved;
    setWork({ ...work, isSaved: !was });
    toggleSave(wid)
      .then(() => load())
      .catch((e: any) => {
        setWork((p) => (p ? { ...p, isSaved: was } : p));
        Alert.alert('Could not save', e?.message ?? 'Please try again.');
      });
  };
  const onShare = () => {
    // Sharing an unverified work is rejected server-side (it isn't public yet),
    // so don't offer the community option until it's live.
    Alert.alert(work?.title ?? 'Share', undefined, [
      ...(isLive ? [{ text: 'Share to a community', onPress: () => setShareOpen(true) }] : []),
      { text: 'Share elsewhere', onPress: () => Share.share({ message: `Check out "${work?.title ?? 'this work'}" on Hatch` }).catch(() => {}) },
      { text: 'Cancel', style: 'cancel' },
    ]);
  };
  /** Outbound link: record the click (ranking signal) before handing off to the OS. */
  const openLink = (label: string, url: string) => {
    const linkType = LINK_TYPES[label];
    if (linkType) recordLinkClick(wid, linkType).catch(() => {});
    Linking.openURL(url).catch(() => {});
  };

  /** Manual re-run of the pipeline, used by both the gate and the plain button. */
  const reverify = async () => {
    setVerifying(true);
    try {
      const res = await requestVerification(wid);
      setVerification({
        postId: wid,
        status: res.status as VerificationReport['status'],
        verified: false,
        published: false,
        generatedAt: null,
        stale: false,
      });
    } catch (e: any) {
      Alert.alert('Cannot verify', e?.message ?? 'Please try again.');
    } finally {
      setVerifying(false);
    }
  };

  const accent = work ? theme.controlColors[work.accent] : null;

  return (
    <Box flex={1} backgroundColor="bg">
      <SafeAreaView style={{ flex: 1 }} edges={['top']}>
        {/* Top bar */}
        <Box flexDirection="row" alignItems="center" justifyContent="space-between" paddingHorizontal={2} paddingVertical={1} borderBottomWidth={1} borderColor="border">
          <IconButton name="chevronLeft" accessibilityLabel="Back" variant="ghost" color="neutral" size={2} onPress={() => router.back()} />
          <Text variant="title" numberOfLines={1} style={{ flex: 1, textAlign: 'center' }}>Work</Text>
          <Box flexDirection="row" alignItems="center">
            {isOwn ? (
              <IconButton
                name="settings"
                accessibilityLabel="Manage work"
                variant="ghost"
                color="neutral"
                size={2}
                onPress={() => router.push({ pathname: '/work/manage', params: { id: wid } })}
              />
            ) : null}
            <IconButton name="bookmark" accessibilityLabel={work?.isSaved ? 'Unsave' : 'Save'} variant="ghost" color={work?.isSaved ? 'accent' : 'neutral'} size={2} onPress={onSave} />
            <IconButton name="share" accessibilityLabel="Share" variant="ghost" color="neutral" size={2} onPress={onShare} />
          </Box>
        </Box>

        {loading ? (
          <Box flex={1} alignItems="center" justifyContent="center"><ActivityIndicator color={theme.colors.accent} /></Box>
        ) : error || !work ? (
          <Box flex={1} alignItems="center" justifyContent="center" gap={3} padding={6}>
            <Icon name="edit" size="lg" color="textMuted" />
            <Text variant="body" color="textMuted" style={{ textAlign: 'center' }}>{error ?? 'This work is unavailable.'}</Text>
            <Button variant="soft" color="accent" size={2} onPress={load}>Try again</Button>
          </Box>
        ) : (
          <>
            <ScrollView showsVerticalScrollIndicator={false}>
              <Box padding={4} gap={4}>
                {/* Author */}
                <Pressable
                  onPress={() =>
                    work.authorUsername &&
                    router.push({ pathname: '/profile/[username]', params: { username: work.authorUsername } })
                  }
                  disabled={!work.authorUsername}
                  accessibilityRole={work.authorUsername ? 'button' : undefined}
                  accessibilityLabel={work.authorUsername ? `View ${work.authorName}'s profile` : undefined}
                >
                  <Box flexDirection="row" alignItems="center" gap={3}>
                    <CircleAvatar size={48} name={work.authorName} uri={work.authorAvatar} />
                    <Box flex={1}>
                      <Box flexDirection="row" alignItems="center" gap={1}>
                        <Text variant="bodyStrong" numberOfLines={1}>{work.authorName}</Text>
                        {work.verified ? <Icon name="check" size="sm" color="accent" /> : null}
                      </Box>
                      {work.authorRole ? <Text variant="caption" color="textMuted" numberOfLines={1}>{work.authorRole}</Text> : null}
                    </Box>
                    {work.authorUsername ? <Icon name="chevronRight" size="sm" color="textSubtle" /> : null}
                  </Box>
                </Pressable>

                {/* Title + meta */}
                <Box gap={2}>
                  <Text variant="title">{work.title}</Text>
                  <Box flexDirection="row" alignItems="center" gap={3} flexWrap="wrap">
                    <Text variant="label" color="accent">{work.typeLabel}</Text>
                    {work.dateLabel ? (
                      <Box flexDirection="row" alignItems="center" gap={1.5}>
                        <Icon name="calendar" size="sm" color="textMuted" />
                        <Text variant="label" color="textMuted">{work.dateLabel}</Text>
                      </Box>
                    ) : null}
                  </Box>
                  {work.summary ? <Text variant="body" color="text" style={{ fontSize: 14, lineHeight: 20 }}>{work.summary}</Text> : null}
                </Box>

                {/* Cover (placeholder) */}
                <Box style={{ height: 190, backgroundColor: accent!.soft.bg }} borderRadius={5} alignItems="center" justifyContent="center">
                  <Icon name="image" size="lg" tint={accent!.solid.bg} />
                </Box>

                {/* Intents */}
                {work.intents.length > 0 ? (
                  <Box flexDirection="row" alignItems="center" gap={2} flexWrap="wrap">
                    {work.intents.map((i, idx) => (
                      <Box key={`${i.label}-${idx}`} flexDirection="row" alignItems="center" gap={1}>
                        {i.active ? <Box width={6} height={6} borderRadius="full" backgroundColor="success" /> : null}
                        <Tag size="sm" selected={i.active}>{i.label}</Tag>
                      </Box>
                    ))}
                  </Box>
                ) : null}

                {/* Content blocks */}
                {work.blocks.length > 0 ? (
                  <Box gap={3}>
                    {work.blocks.map((b) =>
                      b.kind === 'media' ? (
                        <Box key={b.key} style={{ height: 170, backgroundColor: accent!.soft.bg }} borderRadius={5} alignItems="center" justifyContent="center">
                          <Icon name="image" size="lg" tint={accent!.solid.bg} />
                        </Box>
                      ) : (
                        <Text key={b.key} variant="body" color="text" style={{ fontSize: 14, lineHeight: 20 }}>{b.text}</Text>
                      ),
                    )}
                  </Box>
                ) : null}

                {/* Links */}
                {work.links.length > 0 ? (
                  <Box gap={2}>
                    <Text variant="bodyStrong">Links</Text>
                    {work.links.map((l) => (
                      <Pressable key={l.url} onPress={() => openLink(l.label, l.url)} accessibilityRole="link" accessibilityLabel={l.label}>
                        <Box flexDirection="row" alignItems="center" gap={2}>
                          <Icon name="link" size="sm" color="accent" />
                          <Text variant="label" color="accent" numberOfLines={1} style={{ flex: 1 }}>{l.url}</Text>
                        </Box>
                      </Pressable>
                    ))}
                  </Box>
                ) : null}

                {/* Skills */}
                {work.skills.length > 0 ? (
                  <Box gap={2}>
                    <Text variant="bodyStrong">Skills</Text>
                    <Box flexDirection="row" alignItems="center" gap={2} flexWrap="wrap">
                      {work.skills.map((s) => (
                        <Tag key={s} size="sm">{s}</Tag>
                      ))}
                    </Box>
                  </Box>
                ) : null}

                {/* Stats */}
                <Box flexDirection="row" alignItems="center" gap={6} paddingTop={1}>
                  <Box flexDirection="row" alignItems="center" gap={1}>
                    <Icon name="check" size="sm" color="textMuted" />
                    <Text variant="label" color="textMuted">{formatWorkCount(work.vouchCount)} vouches</Text>
                  </Box>
                  <Box flexDirection="row" alignItems="center" gap={1}>
                    <Icon name="eye" size="sm" color="textMuted" />
                    <Text variant="label" color="textMuted">{formatWorkCount(work.viewCount)} views</Text>
                  </Box>
                  <Box flexDirection="row" alignItems="center" gap={1}>
                    <Icon name="comment" size="sm" color="textMuted" />
                    <Text variant="label" color="textMuted">{formatWorkCount(work.commentCount)}</Text>
                  </Box>
                </Box>

                {/* Publish gate — owner-only, above the report itself. */}
                {gate ? (
                  <Box
                    backgroundColor="surfaceHover"
                    borderRadius={4}
                    borderWidth={1}
                    borderColor={gate.tone === 'blocked' ? 'warning' : 'border'}
                    padding={4}
                    gap={2}
                  >
                    <Box flexDirection="row" alignItems="center" gap={2}>
                      {gate.tone === 'pending' ? (
                        <ActivityIndicator size="small" color={theme.colors.accent} />
                      ) : (
                        <Icon name="eyeOff" size="md" color="warning" />
                      )}
                      <Text variant="bodyStrong" color={gate.tone === 'blocked' ? 'warning' : 'text'}>
                        {gate.title}
                      </Text>
                    </Box>
                    <Text variant="caption" color="textMuted">{gate.body}</Text>
                    {verification?.failureReason && gate.tone === 'blocked' ? (
                      <Text variant="caption" color="textSubtle">Reason: {verification.failureReason}</Text>
                    ) : null}
                    {gate.canRetry ? (
                      <Box flexDirection="row" gap={2} paddingTop={1}>
                        <Button
                          variant="solid"
                          color="accent"
                          size={2}
                          onPress={() => router.push({ pathname: '/work/new', params: { editId: wid } })}
                        >
                          Update work
                        </Button>
                        <Button
                          variant="soft"
                          color="accent"
                          size={2}
                          disabled={verifying}
                          onPress={reverify}
                        >
                          {verifying ? 'Verifying…' : 'Try again'}
                        </Button>
                      </Box>
                    ) : null}
                  </Box>
                ) : null}

                {/* Verification */}
                {verification?.verified ? (
                  <Box backgroundColor="surfaceHover" borderRadius={4} padding={4} gap={2}>
                    <Box flexDirection="row" alignItems="center" gap={2}>
                      <Icon name="check" size="md" color="success" />
                      <Text variant="bodyStrong" color="success">Verified Work</Text>
                      <Text variant="caption" color="textMuted">Score {verification.workScore ?? '–'}/100</Text>
                    </Box>
                    {(verification.strongSignals ?? []).length > 0 ? (
                      <Box gap={1}>
                        {verification.strongSignals!.map((s) => (
                          <Box key={s.code} flexDirection="row" alignItems="flex-start" gap={1}>
                            <Text variant="caption" color="success">✓</Text>
                            <Text variant="caption" color="textMuted" style={{ flex: 1 }}>{s.message}</Text>
                          </Box>
                        ))}
                      </Box>
                    ) : null}
                    {verification.stale ? (
                      <Text variant="caption" color="warning">The source has changed since this verification — consider re-verifying.</Text>
                    ) : null}
                    {verification.skills && verification.skills.length > 0 ? (
                      <Box gap={1}>
                        <Text variant="label" color="textMuted">Evidence-backed skills</Text>
                        <Box flexDirection="row" flexWrap="wrap" gap={1}>
                          {verification.skills.filter((s) => s.evidenceBacked).map((s) => (
                            <Tag key={s.skill} size="sm" selected>{s.skill}</Tag>
                          ))}
                        </Box>
                      </Box>
                    ) : null}
                  </Box>
                ) : !gate && verification?.status === 'processing' ? (
                  <Box backgroundColor="surfaceHover" borderRadius={4} padding={4} flexDirection="row" alignItems="center" gap={2}>
                    <ActivityIndicator size="small" color={theme.colors.accent} />
                    <Text variant="body" color="textMuted">Verification in progress…</Text>
                  </Box>
                ) : isOwn ? (
                  <Box gap={2}>
                    {/* The gate already offers "Try again"; this is the plain
                        re-verify for a work that is live but unverified. */}
                    {!gate ? (
                      <Button
                        variant="soft"
                        color="accent"
                        size={2}
                        leading={<Icon name="check" size="sm" color="accent" />}
                        disabled={verifying}
                        onPress={reverify}
                      >
                        {verifying ? 'Verifying…' : 'Verify this work'}
                      </Button>
                    ) : null}
                    {verification?.status === 'completed' && !verification.verified && isOwn ? (
                      <Box gap={1}>
                        {(verification.improvementSuggestions ?? []).map((s, i) => (
                          <Box key={i} flexDirection="row" alignItems="flex-start" gap={1}>
                            <Text variant="caption" color="warning">•</Text>
                            <Text variant="caption" color="textMuted" style={{ flex: 1 }}>{s}</Text>
                          </Box>
                        ))}
                      </Box>
                    ) : null}
                    {verification?.suggestedSkills && verification.suggestedSkills.length > 0 ? (
                      <Box gap={1}>
                        <Text variant="label" color="textMuted">Suggested skills from your work</Text>
                        <Box flexDirection="row" flexWrap="wrap" gap={1}>
                          {verification.suggestedSkills.map((s) => (
                            <Tag key={s} size="sm">{s}</Tag>
                          ))}
                        </Box>
                      </Box>
                    ) : null}
                  </Box>
                ) : null}

                <Box height={16} />
              </Box>
            </ScrollView>

            {/* Pinned Vouch bar — pointless on a work only its author can see. */}
            {isLive ? (
              <Box paddingHorizontal={4} paddingTop={3} borderTopWidth={1} borderColor="border" backgroundColor="bg">
                <SafeAreaView edges={['bottom']}>
                  <Box paddingBottom={3}>
                    <Button
                      variant="solid"
                      color="accent"
                      size={3}
                      leading={<Icon name="check" size="sm" color="onAccent" />}
                      onPress={() => setVouchOpen(true)}
                    >
                      Vouch for skills
                    </Button>
                  </Box>
                </SafeAreaView>
              </Box>
            ) : null}

            <VouchSheet
              visible={vouchOpen}
              postId={wid}
              authorName={work.authorName}
              skills={work.skills}
              onClose={() => setVouchOpen(false)}
              onDone={load}
            />

            <ShareToCommunitySheet visible={shareOpen} postId={wid} onClose={() => setShareOpen(false)} />
          </>
        )}
      </SafeAreaView>
    </Box>
  );
}
