import { useState } from 'react'
import { ScrollView } from 'react-native'
import { router } from 'expo-router'
import { Box, Text, IconButton, TextField, TextArea, Button, Tag, Checkbox } from '@hatch/ui'
import { useAuth } from '../../state/AuthProvider'
import { useCreateCompanyJob } from '../../services/company.hooks'
import { EMPLOYMENT_TYPES, WORK_MODES } from '../../services/company'

function ChipRow({ title, options, value, onChange }: { title: string; options: { key: string; label: string }[]; value: string; onChange: (key: string) => void }) {
  return (
    <Box gap={2}>
      <Text variant="label">{title}</Text>
      <Box flexDirection="row" flexWrap="wrap" gap={2}>
        {options.map((o) => (
          <Tag key={o.key} selected={value === o.key} onPress={() => onChange(o.key)}>{o.label}</Tag>
        ))}
      </Box>
    </Box>
  )
}

function csv(s: string) {
  return s.split(/[\n,]/).map((x) => x.trim()).filter(Boolean)
}

// Port of frontend/src/features/company/NewJobScreen.jsx.
export default function NewJobScreen({ companyId }: { companyId: string }) {
  const { user } = useAuth()
  const create = useCreateCompanyJob(companyId)

  const [roleTitle, setRoleTitle] = useState('')
  const [employmentType, setEmploymentType] = useState('full_time')
  const [workMode, setWorkMode] = useState('remote')
  const [skills, setSkills] = useState('')
  const [locations, setLocations] = useState('')
  const [salaryMin, setSalaryMin] = useState('')
  const [salaryMax, setSalaryMax] = useState('')
  const [description, setDescription] = useState('')
  const [visaSponsorship, setVisaSponsorship] = useState(false)
  const [urgent, setUrgent] = useState(false)
  const [error, setError] = useState('')

  const skillList = csv(skills)
  const canSave = roleTitle.trim().length > 0 && skillList.length > 0 && !create.isPending

  const submit = (status: 'draft' | 'active') => {
    if (!canSave) {
      setError(roleTitle.trim() ? 'Add at least one required skill.' : 'A role title is required.')
      return
    }
    setError('')
    const locationList = csv(locations)
    const body = {
      roleTitle: roleTitle.trim(),
      employmentType,
      workMode,
      skills: skillList.slice(0, 20),
      hiringContactId: user?.id,
      status,
      visaSponsorship,
      urgency: urgent ? 'hiring_urgently' : 'none',
      ...(locationList.length ? { locations: locationList.slice(0, 5) } : {}),
      ...(salaryMin !== '' && Number(salaryMin) >= 0 ? { salaryMin: Math.round(Number(salaryMin)) } : {}),
      ...(salaryMax !== '' && Number(salaryMax) >= 0 ? { salaryMax: Math.round(Number(salaryMax)) } : {}),
      ...(description.trim() ? { description: description.trim() } : {}),
    }
    create.mutate(body, {
      onSuccess: (res: any) => {
        const newJobId = res?.jobId ?? res?.id
        router.replace(newJobId ? (`/company/${companyId}/dashboard/jobs/${newJobId}` as any) : (`/company/${companyId}/dashboard` as any))
      },
      onError: (err: any) => setError(err?.message || 'Could not create the job.'),
    })
  }

  return (
    <Box flex={1} backgroundColor="bg">
      <Box flexDirection="row" alignItems="center" justifyContent="space-between" paddingHorizontal={4} paddingVertical={3} borderBottomWidth={1} style={{ borderColor: 'rgba(0,0,0,0.08)' }}>
        <IconButton name="close" accessibilityLabel="Close" variant="ghost" color="neutral" onPress={() => router.back()} />
        <Text variant="title">New Job</Text>
        <Box flexDirection="row" gap={2}>
          <Button size={2} variant="soft" color="neutral" disabled={!canSave} onPress={() => submit('draft')}>Draft</Button>
          <Button size={2} disabled={!canSave} onPress={() => submit('active')}>{create.isPending ? 'Posting…' : 'Post'}</Button>
        </Box>
      </Box>

      <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 16, paddingBottom: 48, gap: 20 }}>
        {error ? <Text variant="caption" color="dangerText">{error}</Text> : null}

        <Box gap={2}>
          <Text variant="label">Role title *</Text>
          <TextField size={3} value={roleTitle} onChangeText={setRoleTitle} placeholder="e.g. Senior Backend Engineer" accessibilityLabel="Role title" />
        </Box>

        <ChipRow title="Employment type" options={EMPLOYMENT_TYPES as any} value={employmentType} onChange={setEmploymentType} />
        <ChipRow title="Work mode" options={WORK_MODES as any} value={workMode} onChange={setWorkMode} />

        <Box gap={2}>
          <Text variant="label">Required skills * (comma separated)</Text>
          <TextField size={3} value={skills} onChangeText={setSkills} placeholder="go, postgres, kubernetes" accessibilityLabel="Required skills" />
        </Box>

        <Box gap={2}>
          <Text variant="label">Locations (comma separated)</Text>
          <TextField size={3} value={locations} onChangeText={setLocations} placeholder="Bengaluru, Remote" accessibilityLabel="Locations" />
        </Box>

        <Box gap={2}>
          <Text variant="label">Salary range (per year)</Text>
          <Box flexDirection="row" alignItems="center" gap={3}>
            <Box flex={1}>
              <TextField size={3} keyboardType="numeric" value={salaryMin} onChangeText={setSalaryMin} placeholder="Min" accessibilityLabel="Minimum salary" />
            </Box>
            <Text color="textMuted">—</Text>
            <Box flex={1}>
              <TextField size={3} keyboardType="numeric" value={salaryMax} onChangeText={setSalaryMax} placeholder="Max" accessibilityLabel="Maximum salary" />
            </Box>
          </Box>
        </Box>

        <Box gap={2}>
          <Text variant="label">Description</Text>
          <TextArea variant="soft" size={3} value={description} onChangeText={setDescription} placeholder="About the role, the team, what you'll do" accessibilityLabel="Description" />
        </Box>

        <Box flexDirection="row" alignItems="center" gap={3}>
          <Checkbox checked={visaSponsorship} onValueChange={setVisaSponsorship} accessibilityLabel="Visa sponsorship available" />
          <Text variant="body">Visa sponsorship available</Text>
        </Box>
        <Box flexDirection="row" alignItems="center" gap={3}>
          <Checkbox checked={urgent} onValueChange={setUrgent} accessibilityLabel="Mark as hiring urgently" />
          <Text variant="body">Mark as hiring urgently</Text>
        </Box>
      </ScrollView>
    </Box>
  )
}
