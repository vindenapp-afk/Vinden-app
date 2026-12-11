import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Flex,
  Text,
  Heading,
  IconButton,
  TextField,
  TextArea,
  Button,
  Checkbox,
} from '@radix-ui/themes'
import { ArrowLeftIcon } from '@radix-ui/react-icons'
import PhoneShell from '../../components/PhoneShell.jsx'
import { useAuth } from '../../state/AuthProvider.jsx'
import { useProfileMutations } from '../../services/profile.hooks.js'
import { goBack } from '../../utils/goBack.js'

const iso = (d) => (d ? new Date(d).toISOString() : undefined)

export default function EditEducationScreen() {
  const navigate = useNavigate()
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
      {
        onSuccess: () => goBack(navigate),
        onError: (e) => setError(e?.message || 'Could not save.'),
      },
    )
  }

  return (
    <PhoneShell>
      <Flex direction="column" pb="6">
        <Flex align="center" gap="3" px="5" py="3" flexShrink="0">
          <IconButton variant="ghost" color="gray" onClick={() => goBack(navigate)} aria-label="Back">
            <ArrowLeftIcon width="20" height="20" />
          </IconButton>
          <Heading size="5">Add Education</Heading>
        </Flex>

        <Flex direction="column" px="5" gap="5">
          <Flex direction="column" gap="2">
            <Text size="2" weight="bold">School / College / University</Text>
            <TextField.Root size="3" value={institution} maxLength={100} onChange={(e) => setInstitution(e.target.value)} placeholder="e.g. IIT Bombay" />
          </Flex>

          <Flex direction="column" gap="2">
            <Text size="2" weight="bold">Degree</Text>
            <TextField.Root size="3" value={degree} maxLength={100} onChange={(e) => setDegree(e.target.value)} placeholder="e.g. B.Tech" />
          </Flex>

          <Flex direction="column" gap="2">
            <Text size="2" weight="bold">Field of Study</Text>
            <TextField.Root size="3" value={course} maxLength={100} onChange={(e) => setCourse(e.target.value)} placeholder="e.g. Computer Science" />
          </Flex>

          <Flex gap="3">
            <Flex direction="column" gap="2" style={{ flex: 1 }}>
              <Text size="2" weight="bold">Start</Text>
              <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} style={{ padding: 8, borderRadius: 8, border: '1px solid var(--gray-6)' }} />
            </Flex>
            <Flex direction="column" gap="2" style={{ flex: 1 }}>
              <Text size="2" weight="bold">End</Text>
              <input type="date" value={endDate} disabled={isCurrent} onChange={(e) => setEndDate(e.target.value)} style={{ padding: 8, borderRadius: 8, border: '1px solid var(--gray-6)' }} />
            </Flex>
          </Flex>

          <Flex align="center" gap="2" asChild>
            <label>
              <Checkbox checked={isCurrent} onCheckedChange={(v) => setIsCurrent(!!v)} />
              <Text size="2">I currently study here</Text>
            </label>
          </Flex>

          <Flex direction="column" gap="2">
            <Text size="2" weight="bold">Description</Text>
            <TextArea size="3" rows={4} value={description} maxLength={1000} onChange={(e) => setDescription(e.target.value)} placeholder="What did you study?" />
          </Flex>

          {error && <Text size="1" color="red">{error}</Text>}

          <Button size="3" mt="2" disabled={addEducation.isPending} onClick={save}>
            {addEducation.isPending ? 'Saving…' : 'Save'}
          </Button>
        </Flex>
      </Flex>
    </PhoneShell>
  )
}
