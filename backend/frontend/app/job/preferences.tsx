/**
 * Job Preferences — "Job Preference" (Figma 7674:52781). Drives the personalised Jobs feed.
 * Role + work modes + job types (required), then salary range, experience, skills, markets,
 * company size, investment stage, and remote/responsive toggles.
 *   GET /jobs/preferences (prefill) · PUT /jobs/preferences
 * Also hosts the résumé upload (GET/PUT /jobs/resume + media kind `resume`), because the
 * backend gates POST /jobs/:id/apply on having one — without it Apply always 422s.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, TextInput } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import * as DocumentPicker from 'expo-document-picker';
import { useTheme } from '@shopify/restyle';
import { Box, Text, Button, Icon, IconButton, Tag, TextField, Checkbox } from '@hatch/ui';
import type { Theme } from '@hatch/ui';
import { useMediaUpload } from '@/lib/media';
import {
  useJobs,
  WORK_MODES,
  WORK_MODE_LABELS,
  EMPLOYMENT_TYPES,
  EMPLOYMENT_LABELS,
  EXPERIENCE_LEVELS,
  EXPERIENCE_LABELS,
  COMPANY_SIZES,
  COMPANY_SIZE_LABELS,
  INVESTMENT_STAGES,
  INVESTMENT_STAGE_LABELS,
  type JobPreferences,
  type WorkMode,
  type EmploymentType,
  type ExperienceLevel,
  type CompanySize,
  type InvestmentStage,
  experienceBucketFor,
  type ResumeState,
} from '@/lib/jobs';

/** The three content types media's `resume` kind allows. */
const RESUME_MIME_TYPES = [
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
];

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <Box gap={3} paddingHorizontal={4} paddingVertical={4} borderBottomWidth={1} borderColor="border">
      <Text variant="bodyStrong">{title}</Text>
      {children}
    </Box>
  );
}

export default function JobPreferencesScreen() {
  const theme = useTheme<Theme>();
  const { getPreferences, savePreferences, getResume, saveResume } = useJobs();
  const { uploadDocument } = useMediaUpload();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [resume, setResume] = useState<ResumeState | null>(null);
  const [resumeName, setResumeName] = useState<string | null>(null);
  const [uploadingResume, setUploadingResume] = useState(false);
  // Set when the user taps Replace, so that parse may overwrite filled fields.
  const replacedThisSession = useRef(false);
  const [role, setRole] = useState('');
  const [location, setLocation] = useState('');
  const [salaryMin, setSalaryMin] = useState('');
  const [salaryMax, setSalaryMax] = useState('');
  const [workModes, setWorkModes] = useState<WorkMode[]>([]);
  const [jobTypes, setJobTypes] = useState<EmploymentType[]>([]);
  const [experience, setExperience] = useState<ExperienceLevel | null>(null);
  const [companySize, setCompanySize] = useState<CompanySize | null>(null);
  const [investmentStage, setInvestmentStage] = useState<InvestmentStage | null>(null);
  const [skills, setSkills] = useState<string[]>([]);
  const [skillInput, setSkillInput] = useState('');
  const [markets, setMarkets] = useState<string[]>([]);
  const [marketInput, setMarketInput] = useState('');
  const [onlyRemote, setOnlyRemote] = useState(false);
  const [onlyResponsive, setOnlyResponsive] = useState(false);

  useEffect(() => {
    getPreferences()
      .then((res) => {
        const p = res.preferences;
        if (p) {
          setRole(p.role ?? '');
          setLocation(p.location ?? '');
          setSalaryMin(p.salaryMin != null ? String(p.salaryMin) : '');
          setSalaryMax(p.salaryMax != null ? String(p.salaryMax) : '');
          setWorkModes((p.workModes as WorkMode[]) ?? []);
          setJobTypes((p.jobTypes as EmploymentType[]) ?? []);
          setExperience((p.experience as ExperienceLevel) ?? null);
          setCompanySize((p.companySize as CompanySize) ?? null);
          setInvestmentStage((p.investmentStage as InvestmentStage) ?? null);
          setSkills(p.skills ?? []);
          setMarkets(p.markets ?? []);
          setOnlyRemote(!!p.onlyRemote);
          setOnlyResponsive(!!p.onlyResponsive);
        }
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [getPreferences]);

  useEffect(() => {
    getResume()
      .then(setResume)
      .catch(() => setResume({ uploaded: false }));
  }, [getResume]);

  /**
   * Parsing runs async on a worker (upload → sidecar → Groq → keywords), so a
   * freshly-saved résumé always comes back `processing`. Poll until it settles
   * rather than leaving the card reading "reading it now" until the user
   * happens to reopen the screen. Bounded so a stuck parse can't poll forever.
   */
  // Depend on a stable BOOLEAN, not on `resume`: each poll calls setResume, and
  // depending on the object would re-run this effect, restart the interval and
  // reset the attempt budget — polling forever.
  const resumeProcessing = resume?.uploaded === true && resume.status === 'processing';
  useEffect(() => {
    if (!resumeProcessing) return;
    let cancelled = false;
    let tries = 0;
    const timer = setInterval(async () => {
      if (++tries > 15) {
        clearInterval(timer);
        return;
      }
      try {
        const next = await getResume();
        if (cancelled) return;
        setResume(next);
      } catch {
        // Transient — keep polling until the attempt budget runs out.
      }
    }, 2000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [resumeProcessing, getResume]);

  const pickResume = useCallback(async () => {
    const res = await DocumentPicker.getDocumentAsync({ type: RESUME_MIME_TYPES, copyToCacheDirectory: true });
    if (res.canceled || !res.assets?.[0]) return;
    const file = res.assets[0];
    setUploadingResume(true);
    try {
      const mediaId = await uploadDocument(
        { uri: file.uri, mimeType: file.mimeType, size: file.size },
        'resume',
      );
      // An explicit Replace is the user handing us a NEW source of truth, so
      // its parse is allowed to overwrite fields that are already filled.
      replacedThisSession.current = true;
      setResume(await saveResume(mediaId));
      setResumeName(file.name ?? null);
    } catch (e: any) {
      Alert.alert('Could not upload résumé', e?.message ?? 'Please try a PDF or Word document under 10 MB.');
    } finally {
      setUploadingResume(false);
    }
  }, [uploadDocument, saveResume]);

  // Parsing happens async on the server; surface where it got to rather than
  // implying the upload alone is what unlocks matching.
  const resumeStatusLine = (): string => {
    if (!resume || !resume.uploaded) return 'Required before you can apply to jobs.';
    if (resume.status === 'processing') return 'Uploaded — reading it now to match you with jobs.';
    if (resume.status === 'failed') return resume.failureReason || 'We could not read that file. Try another.';
    const n = resume.keywords?.length ?? 0;
    return n > 0 ? `Ready — matching on ${n} skill${n === 1 ? '' : 's'} from your résumé.` : 'Ready.';
  };

  const toggle = <T,>(arr: T[], set: (v: T[]) => void, v: T) => set(arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);
  const addChip = (input: string, arr: string[], set: (v: string[]) => void, clear: () => void) => {
    const s = input.trim();
    if (s && !arr.includes(s) && arr.length < 15) set([...arr, s]);
    clear();
  };

  /**
   * Auto-fill the form from the parsed résumé.
   *
   * The latch is keyed to the PARSE, not to the screen. Keying it to the screen
   * meant a stale already-`ready` résumé consumed the one allowed run on mount,
   * so the parse that arrived seconds later (via the poll, with real
   * suggestions) was ignored and nothing ever filled.
   *
   * Two modes:
   *   initial load  → fill only EMPTY fields; saved preferences win.
   *   after Replace → overwrite too. The user just handed us a new résumé; a
   *                   stale "Fresher" sitting over a CV that says 1 year is
   *                   exactly what they asked us to fix. The note names every
   *                   field touched so nothing changes silently.
   *
   * Waits for `loading` so the preferences fetch can't land afterwards and
   * clobber the prefill.
   */
  const [autofilledFor, setAutofilledFor] = useState<string | null>(null);
  const [autofillNote, setAutofillNote] = useState<string | null>(null);
  useEffect(() => {
    if (loading) return;
    if (!resume?.uploaded || resume.status !== 'ready') return;

    // Identifies THIS parse: a re-upload changes parsedAt (and usually the id).
    const parseKey = `${resume.resumeMediaId}:${resume.parsedAt ?? ''}`;
    if (parseKey === autofilledFor) return;

    const force = replacedThisSession.current;
    const s = resume.suggestions ?? {};
    const applied: string[] = [];

    if (s.role && (force || !role.trim()) && s.role !== role) {
      setRole(s.role);
      applied.push('role');
    }
    if (s.location && (force || !location.trim()) && s.location !== location) {
      setLocation(s.location);
      applied.push('location');
    }
    if (s.yearsExperience != null && (force || !experience)) {
      const bucket = experienceBucketFor(s.yearsExperience);
      if (bucket !== experience) {
        setExperience(bucket);
        applied.push('experience');
      }
    }
    if (resume.keywords.length > 0 && (force || skills.length === 0)) {
      // Union on force so a Replace adds the new CV's skills without dropping
      // any the user added by hand.
      const next = force
        ? [...new Set([...skills, ...resume.keywords])].slice(0, 15)
        : resume.keywords.slice(0, 15);
      if (next.length !== skills.length || next.some((k, i) => k !== skills[i])) {
        setSkills(next);
        applied.push('skills');
      }
    }

    setAutofilledFor(parseKey);
    replacedThisSession.current = false;
    setAutofillNote(
      applied.length > 0
        ? `Filled ${applied.join(', ')} from your résumé — edit anything you like.`
        : null,
    );
  }, [loading, autofilledFor, resume, role, location, experience, skills]);

  // Gate on the parse rather than just the upload: saving mid-parse would race
  // the auto-fill and persist a half-empty form. A FAILED parse still lets the
  // user save — otherwise an unreadable PDF locks them out of preferences
  // entirely, and the failure is already surfaced on the résumé card.
  const resumeBlocking = !resume?.uploaded || resume.status === 'processing';
  // salary_min/max are INT4 on the server; anything past this overflows the
  // column and comes back as an opaque 500 instead of a field error.
  const MAX_SALARY = 2_147_483_647;
  const salaryOverflow =
    (Number.isFinite(parseInt(salaryMin, 10)) && parseInt(salaryMin, 10) > MAX_SALARY) ||
    (Number.isFinite(parseInt(salaryMax, 10)) && parseInt(salaryMax, 10) > MAX_SALARY);
  const salaryInverted =
    Number.isFinite(parseInt(salaryMin, 10)) &&
    Number.isFinite(parseInt(salaryMax, 10)) &&
    parseInt(salaryMin, 10) > parseInt(salaryMax, 10);
  const canSave =
    !resumeBlocking &&
    role.trim().length > 0 &&
    workModes.length > 0 &&
    jobTypes.length > 0 &&
    !salaryOverflow &&
    !salaryInverted &&
    !saving;

  const blockedReason = (): string | null => {
    if (!resume?.uploaded) return 'Upload your résumé to save preferences — it powers your job matches.';
    if (resume.status === 'processing') return 'Reading your résumé… we’ll fill in what we can find.';
    if (!role.trim()) return 'Add a target role.';
    if (workModes.length === 0) return 'Pick at least one work preference.';
    if (jobTypes.length === 0) return 'Pick at least one job type.';
    if (salaryOverflow) return 'That salary is too large — enter an amount under 2,147,483,647.';
    if (salaryInverted) return 'Minimum salary can’t be higher than the maximum.';
    return null;
  };

  const submit = async () => {
    if (!canSave) return;
    setSaving(true);
    try {
      const min = parseInt(salaryMin, 10);
      const max = parseInt(salaryMax, 10);
      const body: JobPreferences = {
        role: role.trim(),
        workModes,
        jobTypes,
        ...(location.trim() ? { location: location.trim() } : {}),
        ...(Number.isFinite(min) ? { salaryMin: min } : {}),
        ...(Number.isFinite(max) ? { salaryMax: max } : {}),
        ...(skills.length ? { skills } : {}),
        ...(markets.length ? { markets } : {}),
        ...(experience ? { experience } : {}),
        ...(companySize ? { companySize } : {}),
        ...(investmentStage ? { investmentStage } : {}),
        onlyRemote,
        onlyResponsive,
      };
      await savePreferences(body);
      router.back();
    } catch (e: any) {
      Alert.alert('Could not save preferences', e?.message ?? 'Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const chipInput = (placeholder: string, value: string, onChange: (s: string) => void, onAdd: () => void) => (
    <Box flexDirection="row" alignItems="center" gap={2}>
      <Box flex={1} flexDirection="row" alignItems="center" gap={2} backgroundColor="surfaceHover" borderRadius="full" paddingHorizontal={3} style={{ height: 40 }}>
        <Icon name="search" size="md" color="textSubtle" />
        <TextInput
          placeholder={placeholder}
          placeholderTextColor={theme.colors.textSubtle}
          value={value}
          onChangeText={onChange}
          onSubmitEditing={onAdd}
          returnKeyType="done"
          autoCapitalize="none"
          style={{ flex: 1, fontSize: 16, color: theme.colors.text, padding: 0 }}
        />
      </Box>
      <Button variant="soft" color="accent" size={2} disabled={!value.trim()} onPress={onAdd}>Add</Button>
    </Box>
  );

  return (
    <Box flex={1} backgroundColor="bg">
      <SafeAreaView style={{ flex: 1 }} edges={['top', 'bottom']}>
        <Box flexDirection="row" alignItems="center" justifyContent="space-between" paddingHorizontal={2} paddingVertical={1} borderBottomWidth={1} borderColor="border">
          <IconButton name="close" accessibilityLabel="Close" variant="ghost" color="neutral" size={2} onPress={() => router.back()} />
          <Text variant="title">Job Preference</Text>
          <Box paddingRight={2}>
            <Button variant="solid" color="accent" size={2} disabled={!canSave} loading={saving} onPress={submit}>Save</Button>
          </Box>
        </Box>

        {loading ? (
          <Box flex={1} alignItems="center" justifyContent="center"><ActivityIndicator color={theme.colors.accent} /></Box>
        ) : (
          <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
            <Section title="Résumé">
              <Box flexDirection="row" alignItems="center" gap={3}>
                <Box
                  width={44}
                  height={44}
                  borderRadius={3}
                  backgroundColor={resume?.uploaded ? 'accentSubtle' : 'surfaceHover'}
                  alignItems="center"
                  justifyContent="center"
                >
                  <Icon name="upload" size="md" color={resume?.uploaded ? 'accent' : 'textSubtle'} />
                </Box>
                <Box flex={1} gap={1}>
                  <Text variant="bodyStrong" numberOfLines={1}>
                    {resume?.uploaded ? resumeName ?? 'Your résumé' : 'No résumé yet'}
                  </Text>
                  <Text
                    variant="caption"
                    color={resume?.uploaded && resume.status === 'failed' ? 'dangerText' : 'textMuted'}
                  >
                    {resumeStatusLine()}
                  </Text>
                </Box>
                <Button variant="soft" color="accent" size={2} loading={uploadingResume} onPress={pickResume}>
                  {resume?.uploaded ? 'Replace' : 'Upload'}
                </Button>
              </Box>
              {autofillNote ? (
                <Box flexDirection="row" alignItems="center" gap={2} backgroundColor="accentSubtle" borderRadius={3} padding={3}>
                  <Icon name="check" size="sm" color="accent" />
                  <Text variant="caption" color="accentText" style={{ flex: 1 }}>{autofillNote}</Text>
                </Box>
              ) : null}
            </Section>

            <Section title="Role">
              <TextField label="Target role" placeholder="e.g., Product Designer" value={role} onChangeText={setRole} maxLength={120} accessibilityLabel="Target role" />
              <TextField label="Preferred location" placeholder="e.g., Bengaluru (optional)" value={location} onChangeText={setLocation} maxLength={120} accessibilityLabel="Location" />
            </Section>

            <Section title="Work preference">
              <Box flexDirection="row" alignItems="center" gap={2} flexWrap="wrap">
                {WORK_MODES.map((m) => (
                  <Tag key={m} size="md" selected={workModes.includes(m)} onPress={() => toggle(workModes, setWorkModes, m)}>{WORK_MODE_LABELS[m]}</Tag>
                ))}
              </Box>
            </Section>

            <Section title="Job type">
              <Box flexDirection="row" alignItems="center" gap={2} flexWrap="wrap">
                {EMPLOYMENT_TYPES.map((t) => (
                  <Tag key={t} size="md" selected={jobTypes.includes(t)} onPress={() => toggle(jobTypes, setJobTypes, t)}>{EMPLOYMENT_LABELS[t]}</Tag>
                ))}
              </Box>
            </Section>

            <Section title="Salary (per year)">
              <Box flexDirection="row" alignItems="center" gap={2}>
                <Box flex={1}>
                  <TextField label="Min" placeholder="e.g., 1200000" value={salaryMin} onChangeText={setSalaryMin} keyboardType="number-pad" accessibilityLabel="Minimum salary" />
                </Box>
                <Box flex={1}>
                  <TextField label="Max" placeholder="e.g., 1800000" value={salaryMax} onChangeText={setSalaryMax} keyboardType="number-pad" accessibilityLabel="Maximum salary" />
                </Box>
              </Box>
            </Section>

            <Section title="Experience">
              <Box flexDirection="row" alignItems="center" gap={2} flexWrap="wrap">
                {EXPERIENCE_LEVELS.map((e) => (
                  <Tag key={e} size="md" selected={experience === e} onPress={() => setExperience(experience === e ? null : e)}>{EXPERIENCE_LABELS[e]}</Tag>
                ))}
              </Box>
            </Section>

            <Section title="Skills">
              {chipInput('Add a skill', skillInput, setSkillInput, () => addChip(skillInput, skills, setSkills, () => setSkillInput('')))}
              {skills.length > 0 ? (
                <Box flexDirection="row" alignItems="center" gap={2} flexWrap="wrap">
                  {skills.map((s) => (
                    <Tag key={s} size="md" selected onPress={() => setSkills(skills.filter((x) => x !== s))}>{`${s}  ✕`}</Tag>
                  ))}
                </Box>
              ) : null}
            </Section>

            <Section title="Markets">
              {chipInput('Add a market (e.g., Fintech)', marketInput, setMarketInput, () => addChip(marketInput, markets, setMarkets, () => setMarketInput('')))}
              {markets.length > 0 ? (
                <Box flexDirection="row" alignItems="center" gap={2} flexWrap="wrap">
                  {markets.map((m) => (
                    <Tag key={m} size="md" selected onPress={() => setMarkets(markets.filter((x) => x !== m))}>{`${m}  ✕`}</Tag>
                  ))}
                </Box>
              ) : null}
            </Section>

            <Section title="Company size">
              <Box flexDirection="row" alignItems="center" gap={2} flexWrap="wrap">
                {COMPANY_SIZES.map((c) => (
                  <Tag key={c} size="md" selected={companySize === c} onPress={() => setCompanySize(companySize === c ? null : c)}>{COMPANY_SIZE_LABELS[c]}</Tag>
                ))}
              </Box>
            </Section>

            <Section title="Investment stage">
              <Box flexDirection="row" alignItems="center" gap={2} flexWrap="wrap">
                {INVESTMENT_STAGES.map((s) => (
                  <Tag key={s} size="md" selected={investmentStage === s} onPress={() => setInvestmentStage(investmentStage === s ? null : s)}>{INVESTMENT_STAGE_LABELS[s]}</Tag>
                ))}
              </Box>
            </Section>

            <Section title="Filters">
              <Box flexDirection="row" alignItems="center" gap={2}>
                <Checkbox checked={onlyRemote} onValueChange={setOnlyRemote} accessibilityLabel="Only remote companies" />
                <Text variant="body" style={{ flex: 1 }}>Only show jobs at mostly/fully remote companies</Text>
              </Box>
              <Box flexDirection="row" alignItems="center" gap={2}>
                <Checkbox checked={onlyResponsive} onValueChange={setOnlyResponsive} accessibilityLabel="Only responsive companies" />
                <Text variant="body" style={{ flex: 1 }}>Only show jobs at companies highly responsive to applications</Text>
              </Box>
            </Section>

            <Box padding={4} gap={2}>
              {/* Say WHY Save is disabled — a dead button with no explanation
                  reads as a bug, especially while the résumé is still parsing. */}
              {!canSave && !saving && blockedReason() ? (
                <Text variant="caption" color="textMuted" style={{ textAlign: 'center' }}>{blockedReason()}</Text>
              ) : null}
              <Button variant="solid" color="accent" size={3} disabled={!canSave} loading={saving} onPress={submit}>Save preferences</Button>
            </Box>
            <Box height={24} />
          </ScrollView>
        )}
      </SafeAreaView>
    </Box>
  );
}
