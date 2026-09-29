import { useState } from 'react'
import { ScrollView } from 'react-native'
import { router } from 'expo-router'
import { Box, Text, IconButton, TextField, TextArea, Button, Tag, Checkbox } from '@hatch/ui'
import { useAuth } from '../../state/AuthProvider'
import { useProfileMutations } from '../../services/profile.hooks'
import { EMPLOYMENT_TYPES, WORK_MODES } from '../../data/settingsData'

const iso = (d: string) => (d ? new Date(d).toISOString() : undefined)

function ChipRow({ title, options, value, onChange }: { title: string; options: [string, string][]; value: string; onChange: (v: string) => void }) {
  return (
    <Box gap={2}>
      <Text variant="label">{title}</Text>
      <Box flexDirection="row" flexWrap="wrap" gap={2}>
        {options.map(([val, label]) => (
          <Tag key={val} selected={value === val} onPress={() => onChange(val)}>{label}</Tag>
        ))}
      </Box>
    </Box>
  )
}

// Port of frontend/src/features/profile/EditExperienceScreen.jsx. Dates are
// plain "YYYY-MM-DD" text fields — no native date-picker dependency is
// installed yet (would be @react-native-community/datetimepicker).
export default function EditExperienceScreen() {
  const { user } = useAuth()
  const { addExperience } = useProfileMutations(user?.username)

  const [jobTitle, setJobTitle] = useState('')
  const [company, setCompany] = useState('')
  const [employmentType, setEmploymentType] = useState('full_time')
  const [startDate, setStartDate] = useState('')
  const [endDate, setEndDate] = useState('')
  const [isCurrent, setIsCurrent] = useState(false)
  const [location, setLocation] = useState('')
  const [workMode, setWorkMode] = useState('onsite')
  const [description, setDescription] = useState('')
  const [error, setError] = useState('')

  const save = () => {
    if (!jobTitle.trim()) {
      setError('Job title is required.')
      return
    }
    setError('')
    addExperience.mutate(
      {
        jobTitle: jobTitle.trim(),
        company: company.trim() || undefined,
        employmentType,
        startDate: iso(startDate),
        endDate: isCurrent ? undefined : iso(endDate),
        isCurrent,
        location: location.trim() || undefined,
        workMode,
        description: description.trim() || undefined,
      },
      { onSuccess: () => router.back(), onError: (e: any) => setError(e?.message || 'Could not save.') },
    )
  }

  return (
    <ScrollView style={{ flex: 1, backgroundColor: 'white' }} contentContainerStyle={{ paddingBottom: 48 }}>
      <Box flexDirection="row" alignItems="center" gap={3} paddingHorizontal={5} paddingVertical={3}>
        <IconButton name="arrowLeft" accessibilityLabel="Back" variant="ghost" color="neutral" onPress={() => router.back()} />
        <Text variant="heading">Add Experience</Text>
      </Box>

      <Box paddingHorizontal={5} gap={5}>
        <Box gap={2}>
          <Text variant="label">Job Title</Text>
          <TextField size={3} value={jobTitle} maxLength={100} onChangeText={setJobTitle} placeholder="e.g. Product Designer" />
        </Box>
        <Box gap={2}>
          <Text variant="label">Company</Text>
          <TextField size={3} value={company} maxLength={100} onChangeText={setCompany} placeholder="e.g. Acme" />
        </Box>

        <ChipRow title="Employment Type" options={EMPLOYMENT_TYPES} value={employmentType} onChange={setEmploymentType} />

        <Box flexDirection="row" gap={3}>
          <Box flex={1} gap={2}>
            <Text variant="label">Start (YYYY-MM-DD)</Text>
            <TextField size={3} value={startDate} onChangeText={setStartDate} placeholder="2022-01-01" />
          </Box>
          <Box flex={1} gap={2}>
            <Text variant="label">End (YYYY-MM-DD)</Text>
            <TextField size={3} value={endDate} editable={!isCurrent} onChangeText={setEndDate} placeholder="2023-06-01" />
          </Box>
        </Box>

        <Box flexDirection="row" alignItems="center" gap={2}>
          <Checkbox checked={isCurrent} onValueChange={setIsCurrent} accessibilityLabel="I currently work here" />
          <Text variant="body">I currently work here</Text>
        </Box>

        <Box gap={2}>
          <Text variant="label">Location</Text>
          <TextField size={3} value={location} maxLength={100} onChangeText={setLocation} placeholder="City, Country" />
        </Box>

        <ChipRow title="Work Mode" options={WORK_MODES} value={workMode} onChange={setWorkMode} />

        <Box gap={2}>
          <Text variant="label">Description</Text>
          <TextArea size={3} value={description} maxLength={1000} onChangeText={setDescription} placeholder="What did you work on?" />
        </Box>

        {error ? <Text variant="caption" color="dangerText">{error}</Text> : null}

        <Button size={4} disabled={addExperience.isPending} onPress={save}>
          {addExperience.isPending ? 'Saving…' : 'Save'}
        </Button>
      </Box>
    </ScrollView>
  )
}
