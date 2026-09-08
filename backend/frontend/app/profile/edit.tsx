/**
 * Edit profile — basic info + manage skills, experience, education, links.
 *   PATCH /profiles/me · POST/DELETE /profiles/me/{skills,experiences,educations,social-links}
 * Prefilled from GET /profiles/:myUsername. Each list mutation reloads the profile so the
 * screen always reflects the server.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Platform, Pressable, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import DateTimePicker, { type DateTimePickerEvent } from '@react-native-community/datetimepicker';
import { useTheme } from '@shopify/restyle';
import { Box, Text, Button, IconButton, Icon, Tag, TextField, TextArea, Checkbox } from '@hatch/ui';
import type { Theme } from '@hatch/ui';
import {
  useProfile,
  dateRange,
  EMPLOYMENT_LABELS,
  type ApiProfile,
  type EmploymentType,
  type ExperienceBody,
  type EducationBody,
} from '@/lib/profile';

const EMPLOYMENT_TYPES: EmploymentType[] = ['full_time', 'part_time', 'contract', 'internship', 'freelance'];

/** Checkbox composed with a tappable text label (the DS Checkbox is label-less). */
function CheckRow({ label, checked, onToggle }: { label: string; checked: boolean; onToggle: (v: boolean) => void }) {
  return (
    <Pressable onPress={() => onToggle(!checked)} accessibilityRole="checkbox" accessibilityState={{ checked }}>
      <Box flexDirection="row" alignItems="center" gap={2}>
        <Checkbox checked={checked} onValueChange={onToggle} accessibilityLabel={label} />
        <Text variant="body" style={{ fontSize: 14 }}>{label}</Text>
      </Box>
    </Pressable>
  );
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <Box paddingHorizontal={4} paddingVertical={4} borderBottomWidth={1} borderColor="border" gap={3}>
      <Text variant="bodyStrong">{title}</Text>
      {children}
    </Box>
  );
}

/** A tappable date field that opens a native picker; empty until set. */
function DateField({ label, value, onChange }: { label: string; value: Date | null; onChange: (d: Date) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <Box flex={1} gap={1}>
      <Text variant="caption" color="textMuted">{label}</Text>
      <Pressable onPress={() => setOpen(true)} accessibilityRole="button" accessibilityLabel={label}>
        <Box height={32} paddingHorizontal={3} borderWidth={1} borderColor="border" borderRadius={2} backgroundColor="surface" justifyContent="center">
          <Text variant="body" color={value ? 'text' : 'textSubtle'} style={{ fontSize: 14 }}>
            {value ? value.toLocaleDateString(undefined, { month: 'short', year: 'numeric' }) : 'Not set'}
          </Text>
        </Box>
      </Pressable>
      {open ? (
        <DateTimePicker
          value={value ?? new Date()}
          mode="date"
          display="default"
          onChange={(e: DateTimePickerEvent, d?: Date) => {
            setOpen(false);
            if (e.type !== 'dismissed' && d) onChange(d);
          }}
        />
      ) : null}
    </Box>
  );
}

export default function EditProfileScreen() {
  const theme = useTheme<Theme>();
  // Destructure the calls rather than holding the hook object: `useProfile()`
  // returns a new object every render, so `[p]` in a dependency array re-runs the
  // load effect on every render — an unbounded refetch loop that exhausts the
  // per-user rate limit (and then every other screen reports "Rate limit exceeded").
  const {
    me,
    getProfile,
    updateProfile,
    addSkill: apiAddSkill,
    deleteSkill,
    addExperience: apiAddExperience,
    deleteExperience,
    addEducation: apiAddEducation,
    deleteEducation,
    addSocialLink,
    deleteSocialLink,
  } = useProfile();

  const [profile, setProfile] = useState<ApiProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // Basic info
  const [headline, setHeadline] = useState('');
  const [pronouns, setPronouns] = useState('');
  const [location, setLocation] = useState('');
  const [aboutMe, setAboutMe] = useState('');

  // Add-skill
  const [skillDraft, setSkillDraft] = useState('');
  // Add-experience form
  const [expOpen, setExpOpen] = useState(false);
  const [exp, setExp] = useState<{ jobTitle: string; company: string; type: EmploymentType | null; current: boolean; start: Date | null; end: Date | null; location: string; description: string }>({
    jobTitle: '', company: '', type: null, current: false, start: null, end: null, location: '', description: '',
  });
  // Add-education form
  const [eduOpen, setEduOpen] = useState(false);
  const [edu, setEdu] = useState<{ institution: string; degree: string; course: string; current: boolean; start: Date | null; end: Date | null }>({
    institution: '', degree: '', course: '', current: false, start: null, end: null,
  });
  // Add-link form
  const [linkPlatform, setLinkPlatform] = useState('');
  const [linkUrl, setLinkUrl] = useState('');

  const load = useCallback(async () => {
    try {
      const mine = await me();
      if (!mine.username) throw new Error('no username');
      const prof = await getProfile(mine.username);
      setProfile(prof);
      setHeadline(prof.user.headline ?? '');
      setPronouns(prof.user.pronouns ?? '');
      setLocation(prof.user.location ?? '');
      setAboutMe(prof.user.aboutMe ?? '');
    } catch (e: any) {
      Alert.alert('Could not load your profile', e?.message ?? 'Please try again.');
    } finally {
      setLoading(false);
    }
  }, [me, getProfile]);

  useEffect(() => {
    load();
  }, [load]);

  const reload = useCallback(async () => {
    const mine = await me();
    if (mine.username) setProfile(await getProfile(mine.username));
  }, [me, getProfile]);

  const saveBasics = async () => {
    if (saving) return; // a double-tap must not fire two PATCHes + two router.back()
    setSaving(true);
    try {
      await updateProfile({
        headline: headline.trim(),
        pronouns: pronouns.trim(),
        location: location.trim(),
        aboutMe: aboutMe.trim(),
      });
      // Leaving the screen: deliberately NO setSaving(false) after this. The old
      // `finally` block ran one *after* router.back() had begun tearing the screen
      // down, i.e. a state update on an unmounting component mid-transition.
      router.back();
    } catch (e: any) {
      // Only reset when we STAY on the screen.
      setSaving(false);
      Alert.alert('Could not save', e?.message ?? 'Please try again.');
    }
  };

  const addSkill = async () => {
    const s = skillDraft.trim();
    if (!s) return;
    setSkillDraft('');
    try {
      await apiAddSkill(s);
      await reload();
    } catch (e: any) {
      Alert.alert('Could not add skill', e?.message ?? 'Please try again.');
    }
  };
  const removeSkill = async (skill: string) => {
    try {
      await deleteSkill(skill);
      await reload();
    } catch {
      /* ignore */
    }
  };

  const addExperience = async () => {
    if (!exp.jobTitle.trim()) return;
    const body: ExperienceBody = {
      jobTitle: exp.jobTitle.trim(),
      company: exp.company.trim() || undefined,
      employmentType: exp.type ?? undefined,
      isCurrent: exp.current,
      startDate: exp.start ? exp.start.toISOString() : undefined,
      endDate: !exp.current && exp.end ? exp.end.toISOString() : undefined,
      location: exp.location.trim() || undefined,
      description: exp.description.trim() || undefined,
    };
    try {
      await apiAddExperience(body);
      setExp({ jobTitle: '', company: '', type: null, current: false, start: null, end: null, location: '', description: '' });
      setExpOpen(false);
      await reload();
    } catch (e: any) {
      Alert.alert('Could not add experience', e?.message ?? 'Please try again.');
    }
  };

  const addEducation = async () => {
    if (!edu.institution.trim()) return;
    const body: EducationBody = {
      institution: edu.institution.trim(),
      degree: edu.degree.trim() || undefined,
      course: edu.course.trim() || undefined,
      isCurrent: edu.current,
      startDate: edu.start ? edu.start.toISOString() : undefined,
      endDate: !edu.current && edu.end ? edu.end.toISOString() : undefined,
    };
    try {
      await apiAddEducation(body);
      setEdu({ institution: '', degree: '', course: '', current: false, start: null, end: null });
      setEduOpen(false);
      await reload();
    } catch (e: any) {
      Alert.alert('Could not add education', e?.message ?? 'Please try again.');
    }
  };

  const addLink = async () => {
    const platform = linkPlatform.trim();
    const url = linkUrl.trim();
    if (!platform || !url) return;
    try {
      await addSocialLink(platform, url);
      setLinkPlatform('');
      setLinkUrl('');
      await reload();
    } catch (e: any) {
      Alert.alert('Could not add link', e?.message ?? 'Check the URL and try again.');
    }
  };

  if (loading) {
    return (
      <Box flex={1} backgroundColor="bg" alignItems="center" justifyContent="center">
        <ActivityIndicator color={theme.colors.accent} />
      </Box>
    );
  }

  const u = profile?.user;

  return (
    <Box flex={1} backgroundColor="bg">
      <SafeAreaView style={{ flex: 1 }} edges={['top', 'bottom']}>
        {/* Header */}
        <Box flexDirection="row" alignItems="center" justifyContent="space-between" paddingHorizontal={2} paddingVertical={1} borderBottomWidth={1} borderColor="border">
          <IconButton name="close" accessibilityLabel="Cancel" variant="ghost" color="neutral" size={2} onPress={() => router.back()} />
          <Text variant="title">Edit profile</Text>
          <Box paddingRight={2}>
            <Button variant="solid" color="accent" size={2} disabled={saving} onPress={saveBasics}>{saving ? 'Saving…' : 'Save'}</Button>
          </Box>
        </Box>

        <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          {/* Basic info */}
          <Card title="Basic info">
            <TextField label="Headline" placeholder="e.g. Product Designer at Hatch" value={headline} onChangeText={setHeadline} maxLength={100} accessibilityLabel="Headline" />
            <TextField label="Pronouns" placeholder="e.g. she/her" value={pronouns} onChangeText={setPronouns} maxLength={50} accessibilityLabel="Pronouns" />
            <TextField label="Location" placeholder="City, Country" value={location} onChangeText={setLocation} maxLength={100} accessibilityLabel="Location" />
            <TextArea label="About" placeholder="Tell people about yourself" value={aboutMe} onChangeText={setAboutMe} maxLength={1500} accessibilityLabel="About" />
          </Card>

          {/* Skills */}
          <Card title="Skills">
            {u && u.skills.length > 0 ? (
              <Box flexDirection="row" flexWrap="wrap" gap={2}>
                {u.skills.map((s) => (
                  <Pressable key={s.skill} onPress={() => removeSkill(s.skill)} accessibilityRole="button" accessibilityLabel={`Remove ${s.skill}`}>
                    <Tag size="md" selected>{`${s.skill}  ✕`}</Tag>
                  </Pressable>
                ))}
              </Box>
            ) : (
              <Text variant="caption" color="textMuted">No skills yet.</Text>
            )}
            <Box flexDirection="row" alignItems="flex-end" gap={2}>
              <Box flex={1}>
                <TextField label="Add a skill" placeholder="e.g. TypeScript" value={skillDraft} onChangeText={setSkillDraft} maxLength={50} onSubmitEditing={addSkill} accessibilityLabel="Add a skill" />
              </Box>
              <IconButton name="plus" accessibilityLabel="Add skill" variant="solid" color="accent" size={2} disabled={!skillDraft.trim()} onPress={addSkill} />
            </Box>
          </Card>

          {/* Experience */}
          <Card title="Experience">
            {u?.experiences.map((e) => (
              <Box key={e.id} flexDirection="row" alignItems="flex-start" gap={2}>
                <Box flex={1}>
                  <Text variant="bodyStrong" numberOfLines={1}>{e.jobTitle}</Text>
                  <Text variant="caption" color="textMuted">{[e.company, dateRange(e.startDate, e.endDate, e.isCurrent)].filter(Boolean).join(' · ')}</Text>
                </Box>
                <IconButton name="close" accessibilityLabel={`Delete ${e.jobTitle}`} variant="ghost" color="error" size={1} onPress={() => deleteExperience(e.id).then(reload).catch(() => {})} />
              </Box>
            ))}
            {expOpen ? (
              <Box gap={3} borderWidth={1} borderColor="border" borderRadius={3} padding={3}>
                <TextField label="Title" placeholder="Job title" value={exp.jobTitle} onChangeText={(v) => setExp((x) => ({ ...x, jobTitle: v }))} accessibilityLabel="Job title" />
                <TextField label="Company" placeholder="Company" value={exp.company} onChangeText={(v) => setExp((x) => ({ ...x, company: v }))} accessibilityLabel="Company" />
                <Box flexDirection="row" flexWrap="wrap" gap={2}>
                  {EMPLOYMENT_TYPES.map((t) => (
                    <Tag key={t} size="sm" selected={exp.type === t} onPress={() => setExp((x) => ({ ...x, type: x.type === t ? null : t }))}>{EMPLOYMENT_LABELS[t]}</Tag>
                  ))}
                </Box>
                <CheckRow label="I currently work here" checked={exp.current} onToggle={(v) => setExp((x) => ({ ...x, current: v }))} />
                <Box flexDirection="row" gap={3}>
                  <DateField label="Start" value={exp.start} onChange={(d) => setExp((x) => ({ ...x, start: d }))} />
                  {!exp.current ? <DateField label="End" value={exp.end} onChange={(d) => setExp((x) => ({ ...x, end: d }))} /> : null}
                </Box>
                <TextField label="Location" placeholder="City / Remote" value={exp.location} onChangeText={(v) => setExp((x) => ({ ...x, location: v }))} accessibilityLabel="Experience location" />
                <TextArea label="Description" placeholder="What did you do?" value={exp.description} onChangeText={(v) => setExp((x) => ({ ...x, description: v }))} maxLength={1000} accessibilityLabel="Experience description" />
                <Box flexDirection="row" gap={2}>
                  <Button variant="ghost" color="neutral" size={1} onPress={() => setExpOpen(false)}>Cancel</Button>
                  <Button variant="solid" color="accent" size={1} disabled={!exp.jobTitle.trim()} onPress={addExperience}>Add</Button>
                </Box>
              </Box>
            ) : (
              <Button variant="soft" color="accent" size={1} onPress={() => setExpOpen(true)}>+ Add experience</Button>
            )}
          </Card>

          {/* Education */}
          <Card title="Education">
            {u?.educations.map((e) => (
              <Box key={e.id} flexDirection="row" alignItems="flex-start" gap={2}>
                <Box flex={1}>
                  <Text variant="bodyStrong" numberOfLines={1}>{e.institution}</Text>
                  <Text variant="caption" color="textMuted">{[e.degree, dateRange(e.startDate, e.endDate, e.isCurrent)].filter(Boolean).join(' · ')}</Text>
                </Box>
                <IconButton name="close" accessibilityLabel={`Delete ${e.institution}`} variant="ghost" color="error" size={1} onPress={() => deleteEducation(e.id).then(reload).catch(() => {})} />
              </Box>
            ))}
            {eduOpen ? (
              <Box gap={3} borderWidth={1} borderColor="border" borderRadius={3} padding={3}>
                <TextField label="Institution" placeholder="School / University" value={edu.institution} onChangeText={(v) => setEdu((x) => ({ ...x, institution: v }))} accessibilityLabel="Institution" />
                <TextField label="Degree" placeholder="e.g. B.Tech" value={edu.degree} onChangeText={(v) => setEdu((x) => ({ ...x, degree: v }))} accessibilityLabel="Degree" />
                <TextField label="Course" placeholder="e.g. Computer Science" value={edu.course} onChangeText={(v) => setEdu((x) => ({ ...x, course: v }))} accessibilityLabel="Course" />
                <CheckRow label="I currently study here" checked={edu.current} onToggle={(v) => setEdu((x) => ({ ...x, current: v }))} />
                <Box flexDirection="row" gap={3}>
                  <DateField label="Start" value={edu.start} onChange={(d) => setEdu((x) => ({ ...x, start: d }))} />
                  {!edu.current ? <DateField label="End" value={edu.end} onChange={(d) => setEdu((x) => ({ ...x, end: d }))} /> : null}
                </Box>
                <Box flexDirection="row" gap={2}>
                  <Button variant="ghost" color="neutral" size={1} onPress={() => setEduOpen(false)}>Cancel</Button>
                  <Button variant="solid" color="accent" size={1} disabled={!edu.institution.trim()} onPress={addEducation}>Add</Button>
                </Box>
              </Box>
            ) : (
              <Button variant="soft" color="accent" size={1} onPress={() => setEduOpen(true)}>+ Add education</Button>
            )}
          </Card>

          {/* Links */}
          <Card title="Links">
            {u?.socialLinks.map((l) => (
              <Box key={l.platform} flexDirection="row" alignItems="center" gap={2}>
                <Icon name="link" size="sm" color="accent" />
                <Box flex={1}>
                  <Text variant="body" style={{ fontSize: 14 }} numberOfLines={1}>{l.platform}</Text>
                  <Text variant="caption" color="textMuted" numberOfLines={1}>{l.url}</Text>
                </Box>
                <IconButton name="close" accessibilityLabel={`Delete ${l.platform}`} variant="ghost" color="error" size={1} onPress={() => deleteSocialLink(l.platform).then(reload).catch(() => {})} />
              </Box>
            ))}
            <Box flexDirection="row" gap={2}>
              <Box flex={1}><TextField label="Platform" placeholder="e.g. GitHub" value={linkPlatform} onChangeText={setLinkPlatform} maxLength={50} accessibilityLabel="Link platform" /></Box>
              <Box flex={2}><TextField label="URL" placeholder="https://…" value={linkUrl} onChangeText={setLinkUrl} autoCapitalize="none" keyboardType="url" accessibilityLabel="Link URL" /></Box>
            </Box>
            <Button variant="soft" color="accent" size={1} disabled={!linkPlatform.trim() || !linkUrl.trim()} onPress={addLink}>Add link</Button>
          </Card>

          <Box height={40} />
        </ScrollView>
      </SafeAreaView>
    </Box>
  );
}
