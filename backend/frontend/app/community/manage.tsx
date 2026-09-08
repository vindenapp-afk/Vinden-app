/**
 * Community admin console (Figma "Admin Panel" 7376:11917 + Moderator/Analyst tabs).
 * Three tabs:
 *   • Admin     — edit community (name/category/icon/description/posting/visibility),
 *                 guidelines editor, event & discussion settings.  PATCH /communities/:id,
 *                 PUT …/guidelines, PUT …/tags
 *   • Moderator — join requests (approve/decline) + reports (action).  GET/POST …/join-requests, …/reports
 *   • Analyst   — analytics over a range.  GET …/analytics
 *
 * Flags: GET /communities/:id doesn't return current postingAccess / discussion settings
 * (backend gap) so those seed to sensible defaults; event/discussion "who" is Everyone|Only
 * Admins only (backend supports no "approved" tier there); profile-icon change uses the
 * media flow and is out of this screen (shown read-only).
 */
import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useTheme } from '@shopify/restyle';
import { Box, Text, Icon, IconButton, Button, Tag, TextField, TextArea } from '@hatch/ui';
import type { Theme } from '@hatch/ui';
import { CircleAvatar } from '@/components/home/CircleAvatar';
import {
  useCommunities,
  COMMUNITY_CATEGORIES,
  POSTING_ACCESS_OPTIONS,
  type ApiCommunityDetail,
  type ApiJoinRequest,
  type ApiCommunityReport,
  type ApiCommunityAnalytics,
} from '@/lib/communities';

type Tab = 'admin' | 'moderator' | 'analyst';
const TABS: { key: Tab; label: string; icon: 'settings' | 'lock' | 'eye' }[] = [
  { key: 'admin', label: 'Admin', icon: 'settings' },
  { key: 'moderator', label: 'Moderator', icon: 'lock' },
  { key: 'analyst', label: 'Analyst', icon: 'eye' },
];

function Check({ on }: { on: boolean }) {
  return (
    <Box
      width={22}
      height={22}
      borderRadius={2}
      borderWidth={on ? 0 : 1.5}
      borderColor="border"
      backgroundColor={on ? 'accent' : 'surface'}
      alignItems="center"
      justifyContent="center"
    >
      {on ? <Icon name="check" size="sm" color="onAccent" /> : null}
    </Box>
  );
}

function Segmented<T extends string>({ value, options, onChange }: { value: T; options: { key: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <Box flexDirection="row" flexWrap="wrap" gap={2}>
      {options.map((o) => (
        <Tag key={o.key} size="md" selected={value === o.key} onPress={() => onChange(o.key)}>
          {o.label}
        </Tag>
      ))}
    </Box>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <Box gap={2} paddingHorizontal={4} paddingTop={4}>
      <Text variant="bodyStrong">{label}</Text>
      {children}
    </Box>
  );
}

export default function CommunityManageScreen() {
  const theme = useTheme<Theme>();
  const params = useLocalSearchParams<{ id: string }>();
  const communityId = String(params.id);
  const c = useCommunities();

  const [tab, setTab] = useState<Tab>('admin');
  const [detail, setDetail] = useState<ApiCommunityDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // form state (admin tab)
  const [name, setName] = useState('');
  const [nameError, setNameError] = useState<string | null>(null);
  const [category, setCategory] = useState<string | null>(null);
  const [description, setDescription] = useState('');
  const [posting, setPosting] = useState<'everyone' | 'approved' | 'admins'>('approved');
  const [visibility, setVisibility] = useState<'public' | 'private'>('public');
  const [guidelines, setGuidelines] = useState<string[]>([]);
  const [eventsEnabled, setEventsEnabled] = useState(true);
  const [eventAccess, setEventAccess] = useState<'everyone' | 'admins'>('everyone');
  const [discussionsEnabled, setDiscussionsEnabled] = useState(true);
  const [discussionAccess, setDiscussionAccess] = useState<'everyone' | 'admins'>('everyone');
  const [saving, setSaving] = useState(false);

  const seed = useCallback((d: ApiCommunityDetail) => {
    setName(d.name);
    setCategory(d.category ?? d.tags?.[0] ?? null);
    setDescription(d.description ?? '');
    setVisibility(d.visibility);
    setGuidelines((d.guidelines ?? []).sort((a, b) => a.ordinal - b.ordinal).map((g) => g.text));
    setEventsEnabled(d.eventsEnabled ?? true);
    setEventAccess(d.eventAccess ?? 'everyone');
  }, []);

  const load = useCallback(async () => {
    try {
      setError(null);
      const d = await c.getDetail(communityId);
      setDetail(d);
      seed(d);
    } catch (e: any) {
      setError(e?.message ?? 'Could not load this community.');
    } finally {
      setLoading(false);
    }
  }, [c, communityId, seed]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const save = async (asDraft: boolean) => {
    setNameError(null);
    if (!name.trim()) { setNameError('Community name is required'); return; }
    setSaving(true);
    try {
      await c.updateCommunity(communityId, {
        name: name.trim(),
        description: description.trim() || undefined,
        category: category ?? undefined,
        visibility,
        postingAccess: posting,
        eventsEnabled,
        eventAccess,
        discussionsEnabled,
        discussionAccess,
      });
      await c.setGuidelines(communityId, guidelines.map((g) => g.trim()).filter(Boolean));
      if (category) await c.setTags(communityId, [category]);
      Alert.alert('Saved', asDraft ? 'Saved as draft.' : 'Community updated.');
      router.back();
    } catch (e: any) {
      const msg = e?.message ?? 'Could not save.';
      if (/name/i.test(msg) && /exist|taken|unique/i.test(msg)) setNameError('This name already exists');
      else Alert.alert('Could not save', msg);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Box flex={1} backgroundColor="bg">
      <SafeAreaView style={{ flex: 1 }} edges={['top', 'bottom']}>
        {/* Header */}
        <Box flexDirection="row" alignItems="center" justifyContent="space-between" paddingHorizontal={2} paddingVertical={1} borderBottomWidth={1} borderColor="border">
          <IconButton name="close" accessibilityLabel="Back" variant="ghost" color="neutral" size={2} onPress={() => router.back()} />
          <Text variant="title" numberOfLines={1}>{detail?.name ?? 'Manage'}</Text>
          {tab === 'admin' ? (
            <Pressable onPress={() => save(false)} disabled={saving} accessibilityRole="button">
              <Text variant="label" color={saving ? 'textSubtle' : 'accent'}>{saving ? 'Saving…' : 'Save'}</Text>
            </Pressable>
          ) : <Box width={44} />}
        </Box>

        {/* Tabs */}
        <Box flexDirection="row" borderBottomWidth={1} borderColor="border" paddingHorizontal={4}>
          {TABS.map((t) => {
            const active = tab === t.key;
            return (
              <Pressable key={t.key} onPress={() => setTab(t.key)} style={{ flex: 1 }} accessibilityRole="button" accessibilityState={{ selected: active }}>
                <Box flexDirection="row" gap={1} alignItems="center" justifyContent="center" paddingVertical={3} borderBottomWidth={1} borderColor={active ? 'accent' : 'transparent'}>
                  <Icon name={t.icon} size="sm" color={active ? 'accent' : 'textMuted'} />
                  <Text variant="label" color={active ? 'accent' : 'textMuted'}>{t.label}</Text>
                </Box>
              </Pressable>
            );
          })}
        </Box>

        {loading ? (
          <Box flex={1} alignItems="center" justifyContent="center"><ActivityIndicator color={theme.colors.accent} /></Box>
        ) : error || !detail ? (
          <Box flex={1} alignItems="center" justifyContent="center" gap={3} padding={6}>
            <Icon name="eyeOff" size="lg" color="textMuted" />
            <Text variant="body" color="textMuted" style={{ textAlign: 'center' }}>{error ?? 'Not found.'}</Text>
            <Pressable onPress={load}><Text variant="label" color="accent">Try again</Text></Pressable>
          </Box>
        ) : tab === 'admin' ? (
          <AdminTab
            {...{ communityId, detail, name, setName, nameError, category, setCategory, description, setDescription, posting, setPosting, visibility, setVisibility, guidelines, setGuidelines, eventsEnabled, setEventsEnabled, eventAccess, setEventAccess, discussionsEnabled, setDiscussionsEnabled, discussionAccess, setDiscussionAccess, saving, save }}
          />
        ) : tab === 'moderator' ? (
          <ModeratorTab communityId={communityId} />
        ) : (
          <AnalystTab communityId={communityId} />
        )}
      </SafeAreaView>
    </Box>
  );
}

// ---------------------------------------------------------------- Admin tab
function AdminTab(p: any) {
  const two = [
    { key: 'everyone' as const, label: 'Everyone' },
    { key: 'admins' as const, label: 'Only Admins' },
  ];
  return (
    <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 24 }}>
      <Field label="Community Name">
        <TextField placeholder="Community name" value={p.name} onChangeText={p.setName} accessibilityLabel="Community name" />
        {p.nameError ? <Text variant="caption" color="dangerText">{p.nameError}</Text> : null}
      </Field>

      <Field label="Category">
        <Box flexDirection="row" flexWrap="wrap" gap={2}>
          {COMMUNITY_CATEGORIES.map((cat: string) => (
            <Tag key={cat} size="md" selected={p.category === cat} onPress={() => p.setCategory(cat)}>{cat}</Tag>
          ))}
        </Box>
      </Field>

      <Field label="Profile Icon">
        <Box flexDirection="row" alignItems="center" gap={3}>
          <CircleAvatar size={56} name={p.name || '?'} uri={p.detail.profileUrl ?? undefined} />
          <Text variant="caption" color="textMuted">Change the icon from the community media settings.</Text>
        </Box>
      </Field>

      <Field label="Description">
        <TextArea placeholder="What is this community about?" value={p.description} onChangeText={p.setDescription} maxLength={500} accessibilityLabel="Description" />
      </Field>

      <Field label="Posting Access">
        <Segmented value={p.posting} options={POSTING_ACCESS_OPTIONS} onChange={p.setPosting} />
      </Field>

      <Field label="Visibility">
        <Segmented value={p.visibility} options={[{ key: 'public', label: 'Public' }, { key: 'private', label: 'Private' }]} onChange={p.setVisibility} />
      </Field>

      {/* Roles & members → dedicated editor */}
      <Box paddingHorizontal={4} paddingTop={4}>
        <Pressable onPress={() => router.push({ pathname: '/community/roles', params: { id: p.communityId } })} accessibilityRole="button">
          <Box flexDirection="row" alignItems="center" justifyContent="space-between" borderWidth={1} borderColor="border" borderRadius={4} paddingHorizontal={4} paddingVertical={3}>
            <Box flexDirection="row" alignItems="center" gap={2}>
              <Icon name="user" size="sm" color="text" />
              <Text variant="bodyStrong">Roles &amp; members</Text>
            </Box>
            <Box flexDirection="row" alignItems="center" gap={1}>
              <Text variant="caption" color="textMuted">{p.detail.memberCount}</Text>
              <Icon name="chevronRight" size="sm" color="textSubtle" />
            </Box>
          </Box>
        </Pressable>
      </Box>

      {/* Guidelines editor */}
      <Field label="Guidelines">
        <Box gap={2}>
          {p.guidelines.map((g: string, i: number) => (
            <Box key={i} flexDirection="row" alignItems="center" gap={2}>
              <Text variant="caption" color="textMuted">{i + 1}</Text>
              <Box flex={1}>
                <TextField
                  placeholder="Max 100 characters"
                  value={g}
                  maxLength={100}
                  onChangeText={(t: string) => p.setGuidelines((prev: string[]) => prev.map((x, idx) => (idx === i ? t : x)))}
                  accessibilityLabel={`Guideline ${i + 1}`}
                />
              </Box>
              <IconButton name="close" accessibilityLabel="Remove guideline" variant="ghost" color="neutral" size={1} onPress={() => p.setGuidelines((prev: string[]) => prev.filter((_, idx) => idx !== i))} />
            </Box>
          ))}
          <Pressable onPress={() => p.setGuidelines((prev: string[]) => [...prev, ''])} accessibilityRole="button">
            <Box flexDirection="row" alignItems="center" gap={1} paddingVertical={1}>
              <Icon name="plus" size="sm" color="accent" />
              <Text variant="label" color="accent">Add Guideline</Text>
            </Box>
          </Pressable>
        </Box>
      </Field>

      {/* Settings */}
      <Box paddingHorizontal={4} paddingTop={5} gap={4}>
        <Text variant="heading">Settings</Text>
        <Box gap={2}>
          <Pressable onPress={() => p.setEventsEnabled((v: boolean) => !v)} accessibilityRole="checkbox" accessibilityState={{ checked: p.eventsEnabled }}>
            <Box flexDirection="row" alignItems="center" gap={3}>
              <Check on={p.eventsEnabled} />
              <Text variant="bodyStrong">Enable community events</Text>
            </Box>
          </Pressable>
          {p.eventsEnabled ? (
            <Box paddingLeft={9} gap={1}>
              <Text variant="caption" color="textMuted">Who can create events?</Text>
              <Segmented value={p.eventAccess} options={two} onChange={p.setEventAccess} />
            </Box>
          ) : null}
        </Box>
        <Box gap={2}>
          <Pressable onPress={() => p.setDiscussionsEnabled((v: boolean) => !v)} accessibilityRole="checkbox" accessibilityState={{ checked: p.discussionsEnabled }}>
            <Box flexDirection="row" alignItems="center" gap={3}>
              <Check on={p.discussionsEnabled} />
              <Text variant="bodyStrong">Enable discussions</Text>
            </Box>
          </Pressable>
          {p.discussionsEnabled ? (
            <Box paddingLeft={9} gap={1}>
              <Text variant="caption" color="textMuted">Who is allowed to participate?</Text>
              <Segmented value={p.discussionAccess} options={two} onChange={p.setDiscussionAccess} />
            </Box>
          ) : null}
        </Box>
      </Box>

      <Box paddingHorizontal={4} paddingTop={6}>
        <Button variant="outline" color="neutral" size={3} disabled={p.saving} onPress={() => p.save(true)}>Save as Draft</Button>
      </Box>
    </ScrollView>
  );
}

// ------------------------------------------------------------ Moderator tab
function ModeratorTab({ communityId }: { communityId: string }) {
  const theme = useTheme<Theme>();
  const c = useCommunities();
  const [requests, setRequests] = useState<ApiJoinRequest[]>([]);
  const [reports, setReports] = useState<ApiCommunityReport[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      const [jr, rep] = await Promise.all([
        c.listJoinRequests(communityId).catch(() => ({ items: [] as ApiJoinRequest[] })),
        c.listReports(communityId).catch(() => ({ items: [] as ApiCommunityReport[] })),
      ]);
      setRequests(jr.items ?? []);
      setReports(rep.items ?? []);
    } finally {
      setLoading(false);
    }
  }, [c, communityId]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const decide = (r: ApiJoinRequest, approve: boolean) => {
    setRequests((prev) => prev.filter((x) => x.userId !== r.userId));
    (approve ? c.approveJoin(communityId, r.userId) : c.declineJoin(communityId, r.userId)).catch(() => load());
  };
  const act = (r: ApiCommunityReport, action: string) => {
    setReports((prev) => prev.filter((x) => x.reportId !== r.reportId));
    c.actionReport(communityId, r.reportId, action).catch(() => load());
  };

  if (loading) return <Box flex={1} alignItems="center" justifyContent="center"><ActivityIndicator color={theme.colors.accent} /></Box>;

  return (
    <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ padding: 16, gap: 24 }}>
      <Box gap={3}>
        <Text variant="bodyStrong">Join requests ({requests.length})</Text>
        {requests.length === 0 ? (
          <Text variant="caption" color="textMuted">No pending requests.</Text>
        ) : requests.map((r) => (
          <Box key={r.userId} flexDirection="row" alignItems="center" gap={3}>
            <CircleAvatar size={40} name={r.name ?? '?'} uri={r.avatarUrl ?? undefined} />
            <Box flex={1}>
              <Text variant="bodyStrong" numberOfLines={1}>{r.name ?? 'Member'}</Text>
              {r.headline ? <Text variant="caption" color="textMuted" numberOfLines={1}>{r.headline}</Text> : null}
            </Box>
            <Button variant="soft" color="neutral" size={1} onPress={() => decide(r, false)}>Decline</Button>
            <Button variant="solid" color="accent" size={1} onPress={() => decide(r, true)}>Approve</Button>
          </Box>
        ))}
      </Box>

      <Box gap={3}>
        <Text variant="bodyStrong">Reports ({reports.length})</Text>
        {reports.length === 0 ? (
          <Text variant="caption" color="textMuted">Nothing to review.</Text>
        ) : reports.map((r) => (
          <Box key={r.reportId} borderWidth={1} borderColor="border" borderRadius={4} padding={3} gap={2}>
            <Box flexDirection="row" alignItems="center" gap={2}>
              <Tag size="sm">{r.target.type}</Tag>
              <Text variant="caption" color="textMuted" numberOfLines={1}>{r.reason}</Text>
            </Box>
            {r.target.preview ? <Text variant="body" style={{ fontSize: 14 }} numberOfLines={2}>{r.target.preview}</Text> : null}
            <Box flexDirection="row" gap={2} justifyContent="flex-end">
              <Button variant="soft" color="neutral" size={1} onPress={() => act(r, 'dismiss')}>Dismiss</Button>
              <Button variant="soft" color="error" size={1} onPress={() => act(r, 'remove')}>Remove content</Button>
            </Box>
          </Box>
        ))}
      </Box>
    </ScrollView>
  );
}

// -------------------------------------------------------------- Analyst tab
function AnalystTab({ communityId }: { communityId: string }) {
  const theme = useTheme<Theme>();
  const c = useCommunities();
  const [range, setRange] = useState<'7' | '30' | '90' | 'all'>('30');
  const [data, setData] = useState<ApiCommunityAnalytics | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try { setData(await c.getAnalytics(communityId, range)); } catch { setData(null); } finally { setLoading(false); }
  }, [c, communityId, range]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const tiles = data
    ? [
        { label: 'Members', value: data.memberCount, color: 'neutral' as const },
        { label: 'Joined', value: data.membersJoined, color: 'success' as const },
        { label: 'Left', value: data.membersLeft, color: 'error' as const },
        { label: 'Posts', value: data.postsCreated, color: 'accent' as const },
        { label: 'Events', value: data.eventsCreated, color: 'warning' as const },
      ]
    : [];

  return (
    <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ padding: 16, gap: 16 }}>
      <Box flexDirection="row" gap={2}>
        {(['7', '30', '90', 'all'] as const).map((r) => (
          <Tag key={r} size="md" selected={range === r} onPress={() => setRange(r)}>{r === 'all' ? 'All' : `${r}d`}</Tag>
        ))}
      </Box>
      {loading ? (
        <Box paddingVertical={10} alignItems="center"><ActivityIndicator color={theme.colors.accent} /></Box>
      ) : !data ? (
        <Text variant="body" color="textMuted">Analytics unavailable.</Text>
      ) : (
        <Box flexDirection="row" flexWrap="wrap" gap={3}>
          {tiles.map((t) => {
            const soft = theme.controlColors[t.color].soft;
            return (
              <Box key={t.label} style={{ backgroundColor: soft.bg, width: '47%' }} borderRadius={5} padding={4} gap={1}>
                <Text variant="display" style={{ color: soft.fg }}>{t.value}</Text>
                <Text variant="label" style={{ color: soft.fg }}>{t.label}</Text>
              </Box>
            );
          })}
        </Box>
      )}
    </ScrollView>
  );
}
