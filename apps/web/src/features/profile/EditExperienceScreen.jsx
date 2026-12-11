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
import Chip from '../../components/Chip.jsx'
import { useAuth } from '../../state/AuthProvider.jsx'
import { useProfileMutations } from '../../services/profile.hooks.js'
import { goBack } from '../../utils/goBack.js'

const EMPLOYMENT_TYPES = [
  ['full_time', 'Full-time'],
  ['part_time', 'Part-time'],
  ['contract', 'Contract'],
  ['internship', 'Internship'],
  ['freelance', 'Freelance'],
  ['co_founder', 'Co-founder'],
]
const WORK_MODES = [
  ['onsite', 'On-site'],
  ['hybrid', 'Hybrid'],
  ['remote', 'Remote'],
]

const iso = (d) => (d ? new Date(d).toISOString() : undefined)

function ChipRow({ title, options, value, onChange }) {
  return (
    <Flex direction="column" gap="2">
      <Text size="2" weight="bold">{title}</Text>
      <Flex gap="2" wrap="wrap">
        {options.map(([val, label]) => (
          <Chip key={val} label={label} selected={value === val} onClick={() => onChange(val)} />
        ))}
      </Flex>
    </Flex>
  )
}

export default function EditExperienceScreen() {
  const navigate = useNavigate()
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
          <Heading size="5">Add Experience</Heading>
        </Flex>

        <Flex direction="column" px="5" gap="5">
          <Flex direction="column" gap="2">
            <Text size="2" weight="bold">Job Title</Text>
            <TextField.Root size="3" value={jobTitle} maxLength={100} onChange={(e) => setJobTitle(e.target.value)} placeholder="e.g. Product Designer" />
          </Flex>

          <Flex direction="column" gap="2">
            <Text size="2" weight="bold">Company</Text>
            <TextField.Root size="3" value={company} maxLength={100} onChange={(e) => setCompany(e.target.value)} placeholder="e.g. Acme" />
          </Flex>

          <ChipRow title="Employment Type" options={EMPLOYMENT_TYPES} value={employmentType} onChange={setEmploymentType} />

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
              <Text size="2">I currently work here</Text>
            </label>
          </Flex>

          <Flex direction="column" gap="2">
            <Text size="2" weight="bold">Location</Text>
            <TextField.Root size="3" value={location} maxLength={100} onChange={(e) => setLocation(e.target.value)} placeholder="City, Country" />
          </Flex>

          <ChipRow title="Work Mode" options={WORK_MODES} value={workMode} onChange={setWorkMode} />

          <Flex direction="column" gap="2">
            <Text size="2" weight="bold">Description</Text>
            <TextArea size="3" rows={4} value={description} maxLength={1000} onChange={(e) => setDescription(e.target.value)} placeholder="What did you work on?" />
          </Flex>

          {error && <Text size="1" color="red">{error}</Text>}

          <Button size="3" mt="2" disabled={addExperience.isPending} onClick={save}>
            {addExperience.isPending ? 'Saving…' : 'Save'}
          </Button>
        </Flex>
      </Flex>
    </PhoneShell>
  )
}
