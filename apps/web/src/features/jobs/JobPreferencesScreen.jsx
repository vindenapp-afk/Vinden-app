import { useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Flex, Text, Heading, IconButton, TextField, Button, Checkbox, Callout } from '@radix-ui/themes'
import { ArrowLeftIcon, ExclamationTriangleIcon, FileTextIcon } from '@radix-ui/react-icons'
import PhoneShell from '../../components/PhoneShell.jsx'
import Chip from '../../components/Chip.jsx'
import QueryBoundary from '../../components/QueryBoundary.jsx'
import {
  useJobPreferences,
  useSaveJobPreferences,
  useResume,
  useSaveResume,
} from '../../services/jobs.hooks.js'
import { useMediaUpload } from '../../services/media.hooks.js'
import { goBack } from '../../utils/goBack.js'
import {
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
} from '../../services/jobs.js'

function MultiChips({ title, options, labels, selected, onToggle, note }) {
  return (
    <Flex direction="column" gap="2">
      <Heading as="h2" size="4">{title}</Heading>
      {note && <Text size="1" color="gray">{note}</Text>}
      <Flex gap="2" wrap="wrap">
        {options.map((o) => (
          <Chip key={o} label={labels[o] ?? o} selected={selected.includes(o)} onClick={() => onToggle(o)} />
        ))}
      </Flex>
    </Flex>
  )
}

function SingleChips({ title, options, labels, value, onChange }) {
  return (
    <Flex direction="column" gap="2">
      <Heading as="h2" size="4">{title}</Heading>
      <Flex gap="2" wrap="wrap">
        {options.map((o) => (
          <Chip key={o} label={labels[o] ?? o} selected={value === o} onClick={() => onChange(value === o ? null : o)} />
        ))}
      </Flex>
    </Flex>
  )
}

function ResumeField() {
  const { data: resume } = useResume()
  const saveResume = useSaveResume()
  const upload = useMediaUpload()
  const fileRef = useRef(null)
  const [err, setErr] = useState(null)

  const busy = upload.isPending || saveResume.isPending
  const status = resume?.uploaded
    ? resume.status === 'ready'
      ? 'Résumé on file'
      : resume.status === 'failed'
        ? 'Last résumé failed to parse'
        : 'Résumé processing…'
    : 'No résumé yet — required to apply to jobs'

  const onPick = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setErr(null)
    try {
      const { mediaId } = await upload.mutateAsync({ file, kind: 'resume' })
      await saveResume.mutateAsync(mediaId)
    } catch (e2) {
      setErr(e2?.message || 'Could not upload that résumé.')
    }
  }

  return (
    <Flex direction="column" gap="2">
      <Heading as="h2" size="4">Résumé</Heading>
      <Flex align="center" justify="between" style={{ border: '1px solid var(--gray-5)', borderRadius: 'var(--radius-3)', padding: 12 }}>
        <Flex align="center" gap="2" style={{ minWidth: 0 }}>
          <FileTextIcon width="18" height="18" style={{ color: 'var(--accent-9)', flexShrink: 0 }} />
          <Text size="2" color="gray" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{status}</Text>
        </Flex>
        <Button size="1" variant="soft" disabled={busy} onClick={() => fileRef.current?.click()} style={{ flexShrink: 0 }}>
          {busy ? 'Uploading…' : resume?.uploaded ? 'Replace' : 'Upload'}
        </Button>
      </Flex>
      {err && <Text size="1" color="red">{err}</Text>}
      <input ref={fileRef} type="file" accept=".pdf,.doc,.docx" hidden onChange={onPick} aria-label="Upload résumé" />
    </Flex>
  )
}

function PreferencesForm() {
  const navigate = useNavigate()
  const { data: prefs } = useJobPreferences()
  const save = useSaveJobPreferences()
  const existing = prefs.preferences ?? {}

  const [role, setRole] = useState(existing.role ?? '')
  const [location, setLocation] = useState(existing.location ?? '')
  const [salaryMin, setSalaryMin] = useState(existing.salaryMin ?? '')
  const [salaryMax, setSalaryMax] = useState(existing.salaryMax ?? '')
  const [workModes, setWorkModes] = useState(existing.workModes ?? [])
  const [jobTypes, setJobTypes] = useState(existing.jobTypes ?? [])
  const [skills, setSkills] = useState((existing.skills ?? []).join(', '))
  const [markets, setMarkets] = useState((existing.markets ?? []).join(', '))
  const [experience, setExperience] = useState(existing.experience ?? null)
  const [companySize, setCompanySize] = useState(existing.companySize ?? null)
  const [investmentStage, setInvestmentStage] = useState(existing.investmentStage ?? null)
  const [onlyRemote, setOnlyRemote] = useState(existing.onlyRemote ?? false)
  const [onlyResponsive, setOnlyResponsive] = useState(existing.onlyResponsive ?? false)
  const [error, setError] = useState(null)

  const toggle = (list, setList) => (v) =>
    setList(list.includes(v) ? list.filter((x) => x !== v) : [...list, v])

  const csv = (s) => s.split(/[\n,]/).map((x) => x.trim()).filter(Boolean)

  const canSave = role.trim().length > 0 && workModes.length > 0 && jobTypes.length > 0 && !save.isPending

  const submit = () => {
    if (!canSave) {
      setError('Role, at least one work mode and at least one job type are required.')
      return
    }
    const min = salaryMin !== '' ? Number(salaryMin) : null
    const max = salaryMax !== '' ? Number(salaryMax) : null
    if (min !== null && max !== null && min > max) {
      setError('Minimum salary cannot be higher than maximum salary.')
      return
    }
    setError(null)
    const body = {
      role: role.trim(),
      workModes,
      jobTypes,
      ...(location.trim() ? { location: location.trim() } : {}),
      ...(salaryMin !== '' && Number(salaryMin) >= 0 ? { salaryMin: Math.round(Number(salaryMin)) } : {}),
      ...(salaryMax !== '' && Number(salaryMax) >= 0 ? { salaryMax: Math.round(Number(salaryMax)) } : {}),
      ...(csv(skills).length ? { skills: csv(skills).slice(0, 20) } : {}),
      ...(csv(markets).length ? { markets: csv(markets).slice(0, 10) } : {}),
      ...(experience ? { experience } : {}),
      ...(companySize ? { companySize } : {}),
      ...(investmentStage ? { investmentStage } : {}),
      onlyRemote,
      onlyResponsive,
    }
    save.mutate(body, {
      onSuccess: () => navigate('/jobs'),
      onError: (err) => setError(err?.message || 'Could not save your preferences.'),
    })
  }

  return (
    <Flex direction="column" pb="6">
      <Flex align="center" gap="3" px="5" py="3" flexShrink="0">
        <IconButton variant="ghost" color="gray" onClick={() => goBack(navigate)} aria-label="Back">
          <ArrowLeftIcon width="20" height="20" />
        </IconButton>
        <Heading size="5">Job Preferences</Heading>
      </Flex>

      <Flex direction="column" px="5" gap="6">
        <ResumeField />

        <Flex direction="column" gap="2">
          <Text size="2" weight="bold">Job Role *</Text>
          <TextField.Root size="3" value={role} onChange={(e) => setRole(e.target.value)} placeholder="e.g. Product Designer" aria-label="Job Role" />
        </Flex>

        <Flex direction="column" gap="2">
          <Text size="2" weight="bold">Location</Text>
          <TextField.Root size="3" value={location} onChange={(e) => setLocation(e.target.value)} placeholder="City, Country" aria-label="Location" />
        </Flex>

        <Flex direction="column" gap="2">
          <Text size="2" weight="bold">Salary range (per year)</Text>
          <Flex align="center" gap="3">
            <TextField.Root size="3" type="number" min="0" value={salaryMin} onChange={(e) => setSalaryMin(e.target.value)} aria-label="Minimum salary" style={{ flex: 1 }} placeholder="Min" />
            <Text color="gray">—</Text>
            <TextField.Root size="3" type="number" min="0" value={salaryMax} onChange={(e) => setSalaryMax(e.target.value)} aria-label="Maximum salary" style={{ flex: 1 }} placeholder="Max" />
          </Flex>
        </Flex>

        <MultiChips title="Work mode *" options={WORK_MODES} labels={WORK_MODE_LABELS} selected={workModes} onToggle={toggle(workModes, setWorkModes)} />
        <MultiChips title="Job type *" options={EMPLOYMENT_TYPES} labels={EMPLOYMENT_LABELS} selected={jobTypes} onToggle={toggle(jobTypes, setJobTypes)} />

        <Flex direction="column" gap="2">
          <Text size="2" weight="bold">Skills</Text>
          <TextField.Root size="3" value={skills} onChange={(e) => setSkills(e.target.value)} placeholder="figma, prototyping, design systems" aria-label="Skills" />
        </Flex>

        <Flex direction="column" gap="2">
          <Text size="2" weight="bold">Markets</Text>
          <TextField.Root size="3" value={markets} onChange={(e) => setMarkets(e.target.value)} placeholder="fintech, saas, healthcare" aria-label="Markets" />
        </Flex>

        <SingleChips title="Experience" options={EXPERIENCE_LEVELS} labels={EXPERIENCE_LABELS} value={experience} onChange={setExperience} />
        <SingleChips title="Company size (employees)" options={COMPANY_SIZES} labels={COMPANY_SIZE_LABELS} value={companySize} onChange={setCompanySize} />
        <SingleChips title="Investment stage" options={INVESTMENT_STAGES} labels={INVESTMENT_STAGE_LABELS} value={investmentStage} onChange={setInvestmentStage} />

        <Flex align="center" gap="2" asChild>
          <label>
            <Checkbox checked={onlyRemote} onCheckedChange={(v) => setOnlyRemote(!!v)} />
            <Text size="2">Only show jobs at mostly/fully remote companies</Text>
          </label>
        </Flex>
        <Flex align="center" gap="2" asChild>
          <label>
            <Checkbox checked={onlyResponsive} onCheckedChange={(v) => setOnlyResponsive(!!v)} />
            <Text size="2">Only show jobs at companies that respond quickly to applicants</Text>
          </label>
        </Flex>

        {error && (
          <Callout.Root color="red" size="1" role="alert">
            <Callout.Icon><ExclamationTriangleIcon /></Callout.Icon>
            <Callout.Text>{error}</Callout.Text>
          </Callout.Root>
        )}

        <Button size="3" mt="2" disabled={!canSave} onClick={submit}>
          {save.isPending ? 'Saving…' : 'Save preferences'}
        </Button>
      </Flex>
    </Flex>
  )
}

export default function JobPreferencesScreen() {
  return (
    <PhoneShell>
      <QueryBoundary>
        <PreferencesForm />
      </QueryBoundary>
    </PhoneShell>
  )
}
