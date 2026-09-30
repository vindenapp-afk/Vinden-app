import { useState } from 'react'
import { ScrollView } from 'react-native'
import { router } from 'expo-router'
import { Box, Text, IconButton, TextField, Button, Tag, Checkbox } from '@hatch/ui'
import { QueryBoundary } from '../../components/QueryBoundary'
import { useJobPreferences, useSaveJobPreferences, useResume, useSaveResume } from '../../services/jobs.hooks'
import { useMediaUpload } from '../../services/media.hooks'
import { pickResume } from '../../utils/pickDocument'
import {
  WORK_MODES, WORK_MODE_LABELS, EMPLOYMENT_TYPES, EMPLOYMENT_LABELS,
  EXPERIENCE_LEVELS, EXPERIENCE_LABELS, COMPANY_SIZES, COMPANY_SIZE_LABELS,
  INVESTMENT_STAGES, INVESTMENT_STAGE_LABELS,
} from '../../services/jobs'

function MultiChips({ title, options, labels, selected, onToggle }: { title: string; options: string[]; labels: Record<string, string>; selected: string[]; onToggle: (v: string) => void }) {
  return (
    <Box gap={2}>
      <Text variant="title">{title}</Text>
      <Box flexDirection="row" flexWrap="wrap" gap={2}>
        {options.map((o) => (
          <Tag key={o} selected={selected.includes(o)} onPress={() => onToggle(o)}>{labels[o] ?? o}</Tag>
        ))}
      </Box>
    </Box>
  )
}

function SingleChips({ title, options, labels, value, onChange }: { title: string; options: string[]; labels: Record<string, string>; value: string | null; onChange: (v: string | null) => void }) {
  return (
    <Box gap={2}>
      <Text variant="title">{title}</Text>
      <Box flexDirection="row" flexWrap="wrap" gap={2}>
        {options.map((o) => (
          <Tag key={o} selected={value === o} onPress={() => onChange(value === o ? null : o)}>{labels[o] ?? o}</Tag>
        ))}
      </Box>
    </Box>
  )
}

function ResumeField() {
  const { data: resume } = useResume() as { data: any }
  const saveResume = useSaveResume()
  const upload = useMediaUpload()
  const [err, setErr] = useState('')

  const busy = upload.isPending || saveResume.isPending
  const status = resume?.uploaded
    ? resume.status === 'ready'
      ? 'Résumé on file'
      : resume.status === 'failed'
        ? 'Last résumé failed to parse'
        : 'Résumé processing…'
    : 'No résumé yet — required to apply to jobs'

  const onPick = async () => {
    setErr('')
    try {
      const picked = await pickResume()
      if (!picked) return
      const { mediaId } = await upload.mutateAsync({ file: picked.blob, kind: 'resume' })
      await saveResume.mutateAsync(mediaId)
    } catch (e: any) {
      setErr(e?.message || 'Could not upload that résumé.')
    }
  }

  return (
    <Box gap={2}>
      <Text variant="title">Résumé</Text>
      <Box flexDirection="row" alignItems="center" justifyContent="space-between" gap={3} borderWidth={1} borderRadius={4} padding={3} style={{ borderColor: 'rgba(0,0,0,0.12)' }}>
        <Text variant="body" color="textMuted" style={{ flex: 1 }} numberOfLines={1}>{status}</Text>
        <Button size={2} variant="soft" disabled={busy} onPress={onPick}>
          {busy ? 'Uploading…' : resume?.uploaded ? 'Replace' : 'Upload'}
        </Button>
      </Box>
      {err ? <Text variant="caption" color="dangerText">{err}</Text> : null}
    </Box>
  )
}

// Port of frontend/src/features/jobs/JobPreferencesScreen.jsx.
function PreferencesForm() {
  const { data: prefs } = useJobPreferences()
  const save = useSaveJobPreferences()
  const existing: any = prefs.preferences ?? {}

  const [role, setRole] = useState(existing.role ?? '')
  const [location, setLocation] = useState(existing.location ?? '')
  const [salaryMin, setSalaryMin] = useState(existing.salaryMin?.toString() ?? '')
  const [salaryMax, setSalaryMax] = useState(existing.salaryMax?.toString() ?? '')
  const [workModes, setWorkModes] = useState<string[]>(existing.workModes ?? [])
  const [jobTypes, setJobTypes] = useState<string[]>(existing.jobTypes ?? [])
  const [skills, setSkills] = useState((existing.skills ?? []).join(', '))
  const [experience, setExperience] = useState<string | null>(existing.experience ?? null)
  const [companySize, setCompanySize] = useState<string | null>(existing.companySize ?? null)
  const [investmentStage, setInvestmentStage] = useState<string | null>(existing.investmentStage ?? null)
  const [onlyRemote, setOnlyRemote] = useState(existing.onlyRemote ?? false)
  const [onlyResponsive, setOnlyResponsive] = useState(existing.onlyResponsive ?? false)
  const [error, setError] = useState('')

  const toggle = (list: string[], setList: (v: string[]) => void) => (v: string) =>
    setList(list.includes(v) ? list.filter((x) => x !== v) : [...list, v])

  const csv = (s: string) => s.split(/[\n,]/).map((x) => x.trim()).filter(Boolean)

  const canSave = role.trim().length > 0 && workModes.length > 0 && jobTypes.length > 0 && !save.isPending

  const submit = () => {
    if (!canSave) {
      setError('Role, at least one work mode and at least one job type are required.')
      return
    }
    setError('')
    const body = {
      role: role.trim(),
      workModes,
      jobTypes,
      ...(location.trim() ? { location: location.trim() } : {}),
      ...(salaryMin !== '' && Number(salaryMin) >= 0 ? { salaryMin: Math.round(Number(salaryMin)) } : {}),
      ...(salaryMax !== '' && Number(salaryMax) >= 0 ? { salaryMax: Math.round(Number(salaryMax)) } : {}),
      ...(csv(skills).length ? { skills: csv(skills).slice(0, 20) } : {}),
      ...(experience ? { experience } : {}),
      ...(companySize ? { companySize } : {}),
      ...(investmentStage ? { investmentStage } : {}),
      onlyRemote,
      onlyResponsive,
    }
    save.mutate(body, {
      onSuccess: () => router.replace('/(tabs)/jobs' as any),
      onError: (err: any) => setError(err?.message || 'Could not save your preferences.'),
    })
  }

  return (
    <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 48, gap: 24 }}>
      {error ? <Text variant="caption" color="dangerText">{error}</Text> : null}

      <ResumeField />

      <Box gap={2}>
        <Text variant="label">Job Role *</Text>
        <TextField size={3} value={role} onChangeText={setRole} placeholder="e.g. Product Designer" />
      </Box>

      <Box gap={2}>
        <Text variant="label">Location</Text>
        <TextField size={3} value={location} onChangeText={setLocation} placeholder="City, Country" />
      </Box>

      <Box gap={2}>
        <Text variant="label">Salary range (per year)</Text>
        <Box flexDirection="row" alignItems="center" gap={3}>
          <Box flex={1}><TextField size={3} keyboardType="numeric" value={salaryMin} onChangeText={setSalaryMin} placeholder="Min" /></Box>
          <Text color="textMuted">—</Text>
          <Box flex={1}><TextField size={3} keyboardType="numeric" value={salaryMax} onChangeText={setSalaryMax} placeholder="Max" /></Box>
        </Box>
      </Box>

      <MultiChips title="Work mode *" options={WORK_MODES} labels={WORK_MODE_LABELS} selected={workModes} onToggle={toggle(workModes, setWorkModes)} />
      <MultiChips title="Job type *" options={EMPLOYMENT_TYPES} labels={EMPLOYMENT_LABELS} selected={jobTypes} onToggle={toggle(jobTypes, setJobTypes)} />

      <Box gap={2}>
        <Text variant="label">Skills</Text>
        <TextField size={3} value={skills} onChangeText={setSkills} placeholder="figma, prototyping, design systems" />
      </Box>

      <SingleChips title="Experience" options={EXPERIENCE_LEVELS} labels={EXPERIENCE_LABELS} value={experience} onChange={setExperience} />
      <SingleChips title="Company size (employees)" options={COMPANY_SIZES} labels={COMPANY_SIZE_LABELS} value={companySize} onChange={setCompanySize} />
      <SingleChips title="Investment stage" options={INVESTMENT_STAGES} labels={INVESTMENT_STAGE_LABELS} value={investmentStage} onChange={setInvestmentStage} />

      <Box flexDirection="row" alignItems="center" gap={2}>
        <Checkbox checked={onlyRemote} onValueChange={setOnlyRemote} accessibilityLabel="Only remote companies" />
        <Text variant="body" style={{ flex: 1 }}>Only show jobs at mostly/fully remote companies</Text>
      </Box>
      <Box flexDirection="row" alignItems="center" gap={2}>
        <Checkbox checked={onlyResponsive} onValueChange={setOnlyResponsive} accessibilityLabel="Only responsive companies" />
        <Text variant="body" style={{ flex: 1 }}>Only show jobs at companies that respond quickly to applicants</Text>
      </Box>

      <Button size={4} disabled={!canSave} onPress={submit}>
        {save.isPending ? 'Saving…' : 'Save preferences'}
      </Button>
    </ScrollView>
  )
}

export default function JobPreferencesScreen() {
  return (
    <Box flex={1} backgroundColor="bg">
      <Box flexDirection="row" alignItems="center" gap={3} paddingHorizontal={5} paddingVertical={3}>
        <IconButton name="arrowLeft" accessibilityLabel="Back" variant="ghost" color="neutral" onPress={() => router.back()} />
        <Text variant="heading">Job Preferences</Text>
      </Box>
      <QueryBoundary>
        <PreferencesForm />
      </QueryBoundary>
    </Box>
  )
}
