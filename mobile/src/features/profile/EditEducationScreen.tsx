import { useState } from 'react'
import { ScrollView } from 'react-native'
import { router } from 'expo-router'
import { Box, Text, IconButton, TextField, TextArea, Button, Checkbox } from '@hatch/ui'
import { useAuth } from '../../state/AuthProvider'
import { useProfileMutations } from '../../services/profile.hooks'

const iso = (d: string) => (d ? new Date(d).toISOString() : undefined)

// Port of frontend/src/features/profile/EditEducationScreen.jsx.
export default function EditEducationScreen() {
  const { user } = useAuth()
  const { addEducation } = useProfileMutations(user?.username)

  const [institution, setInstitution] = useState('')
  const [degree, setDegree] = useState('')
  const [course, setCourse] = useState('')
  const [startDate, setStartDate] = useState('')
  const [endDate, setEndDate] = useState('')
  const [isCurrent, setIsCurrent] = useState(false)
  const [description, setDescription] = useState('')
  const [error, setError] = useState('')

  const save = () => {
    if (!institution.trim()) {
      setError('School / institution is required.')
      return
    }
    setError('')
    addEducation.mutate(
      {
        institution: institution.trim(),
        degree: degree.trim() || undefined,
        course: course.trim() || undefined,
        startDate: iso(startDate),
        endDate: isCurrent ? undefined : iso(endDate),
        isCurrent,
        description: description.trim() || undefined,
      },
      { onSuccess: () => router.back(), onError: (e: any) => setError(e?.message || 'Could not save.') },
    )
  }

  return (
    <ScrollView style={{ flex: 1, backgroundColor: 'white' }} contentContainerStyle={{ paddingBottom: 48 }}>
      <Box flexDirection="row" alignItems="center" gap={3} paddingHorizontal={5} paddingVertical={3}>
        <IconButton name="arrowLeft" accessibilityLabel="Back" variant="ghost" color="neutral" onPress={() => router.back()} />
        <Text variant="heading">Add Education</Text>
      </Box>

      <Box paddingHorizontal={5} gap={5}>
        <Box gap={2}>
          <Text variant="label">School / College / University</Text>
          <TextField size={3} value={institution} maxLength={100} onChangeText={setInstitution} placeholder="e.g. IIT Bombay" />
        </Box>
        <Box gap={2}>
          <Text variant="label">Degree</Text>
          <TextField size={3} value={degree} maxLength={100} onChangeText={setDegree} placeholder="e.g. B.Tech" />
        </Box>
        <Box gap={2}>
          <Text variant="label">Field of Study</Text>
          <TextField size={3} value={course} maxLength={100} onChangeText={setCourse} placeholder="e.g. Computer Science" />
        </Box>

        <Box flexDirection="row" gap={3}>
          <Box flex={1} gap={2}>
            <Text variant="label">Start (YYYY-MM-DD)</Text>
            <TextField size={3} value={startDate} onChangeText={setStartDate} placeholder="2019-08-01" />
          </Box>
          <Box flex={1} gap={2}>
            <Text variant="label">End (YYYY-MM-DD)</Text>
            <TextField size={3} value={endDate} editable={!isCurrent} onChangeText={setEndDate} placeholder="2023-05-01" />
          </Box>
        </Box>

        <Box flexDirection="row" alignItems="center" gap={2}>
          <Checkbox checked={isCurrent} onValueChange={setIsCurrent} accessibilityLabel="I currently study here" />
          <Text variant="body">I currently study here</Text>
        </Box>

        <Box gap={2}>
          <Text variant="label">Description</Text>
          <TextArea size={3} value={description} maxLength={1000} onChangeText={setDescription} placeholder="What did you study?" />
        </Box>

        {error ? <Text variant="caption" color="dangerText">{error}</Text> : null}

        <Button size={4} disabled={addEducation.isPending} onPress={save}>
          {addEducation.isPending ? 'Saving…' : 'Save'}
        </Button>
      </Box>
    </ScrollView>
  )
}
