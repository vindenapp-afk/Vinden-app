import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Flex, Text, Heading, IconButton, TextField, TextArea, Button, Checkbox } from '@radix-ui/themes'
import { ArrowLeftIcon, TrashIcon } from '@radix-ui/react-icons'
import PhoneShell from '../../components/PhoneShell.jsx'
import Chip from '../../components/Chip.jsx'
import { EMPLOYMENT_TYPE_OPTIONS, WORK_MODE_OPTIONS } from '../../data/settingsData.js'

const DEFAULT_COLORS = ['#4F46E5', '#16A34A', '#DB2777', '#0EA5E9', '#D97706', '#7C3AED']

function SingleChipRow({ title, options, value, onChange }) {
  return (
    <Flex direction="column" gap="2">
      <Text size="2" weight="bold">{title}</Text>
      <Flex gap="2" wrap="wrap">
        {options.map((o) => (
          <Chip key={o} label={o} selected={value === o} onClick={() => onChange(o)} />
        ))}
      </Flex>
    </Flex>
  )
}

// Figma's Edit Experience frame. The existing data model stores a single
// combined `location` string ("City · Work Mode") rather than separate
// fields, so this form splits that string apart for editing and re-joins
// it on save to keep every other screen that reads `location` unchanged.
export default function EditExperienceScreen({ experience, setExperience }) {
  const navigate = useNavigate()
  const { index } = useParams()
  // A stale deep link (e.g. browser back to /profile/edit/experience/2
  // after that entry was deleted) shouldn't silently show a blank "Edit"
  // form that no-ops on save — treat an out-of-range index the same as
  // "no index", which falls through to the already-built "Add Experience"
  // flow instead.
  const existing = index !== undefined ? experience[Number(index)] : undefined
  const isEditing = existing !== undefined

  const [locationPart, workModePart] = (() => {
    if (!existing?.location) return ['', WORK_MODE_OPTIONS[0]]
    const parts = existing.location.split(' · ')
    const last = parts[parts.length - 1]
    if (WORK_MODE_OPTIONS.includes(last) && parts.length > 1) {
      return [parts.slice(0, -1).join(' · '), last]
    }
    return [existing.location, WORK_MODE_OPTIONS[0]]
  })()

  const [role, setRole] = useState(existing?.role || '')
  const [company, setCompany] = useState(existing?.company || '')
  const [employmentType, setEmploymentType] = useState(existing?.type || EMPLOYMENT_TYPE_OPTIONS[0])
  const [duration, setDuration] = useState(existing?.duration || '')
  const [currentlyWork, setCurrentlyWork] = useState(existing ? /present/i.test(existing.duration || '') : false)
  const [location, setLocation] = useState(locationPart)
  const [workMode, setWorkMode] = useState(workModePart)
  const [description, setDescription] = useState(existing?.description || '')

  const handleSave = () => {
    const entry = {
      role: role.trim() || 'Untitled Role',
      company: company.trim() || 'Company',
      type: employmentType,
      duration: duration.trim() || (currentlyWork ? 'Present' : ''),
      location: [location.trim(), workMode].filter(Boolean).join(' · '),
      description: description.trim(),
      color: existing?.color || DEFAULT_COLORS[Math.floor(Math.random() * DEFAULT_COLORS.length)],
    }
    setExperience((prev) => (isEditing ? prev.map((e, i) => (i === Number(index) ? entry : e)) : [...prev, entry]))
    navigate(-1)
  }

  const handleRemove = () => {
    setExperience((prev) => prev.filter((_, i) => i !== Number(index)))
    navigate(-1)
  }

  return (
    <PhoneShell>
      <Flex direction="column" pb="6">
        <Flex align="center" justify="between" px="5" py="3" flexShrink="0">
          <Flex align="center" gap="3">
            <IconButton variant="ghost" color="gray" onClick={() => navigate(-1)} aria-label="Back">
              <ArrowLeftIcon width="20" height="20" />
            </IconButton>
            <Heading size="5">{isEditing ? 'Edit Experience' : 'Add Experience'}</Heading>
          </Flex>
          {isEditing && (
            <IconButton variant="ghost" color="red" onClick={handleRemove} aria-label="Remove experience">
              <TrashIcon />
            </IconButton>
          )}
        </Flex>

        <Flex direction="column" px="5" gap="5">
          <Flex direction="column" gap="2">
            <Text size="2" weight="bold">Job Title</Text>
            <TextField.Root size="3" value={role} onChange={(e) => setRole(e.target.value)} placeholder="e.g. Product Designer" />
          </Flex>

          <Flex direction="column" gap="2">
            <Text size="2" weight="bold">Company Name</Text>
            <TextField.Root size="3" value={company} onChange={(e) => setCompany(e.target.value)} placeholder="e.g. Bytecover" />
          </Flex>

          <SingleChipRow title="Employment Type" options={EMPLOYMENT_TYPE_OPTIONS} value={employmentType} onChange={setEmploymentType} />

          <Flex direction="column" gap="2">
            <Text size="2" weight="bold">Duration</Text>
            <TextField.Root size="3" value={duration} onChange={(e) => setDuration(e.target.value)} placeholder="e.g. Mar 2024 - Present" />
            <Flex align="center" gap="2" asChild>
              <label>
                <Checkbox checked={currentlyWork} onCheckedChange={(v) => setCurrentlyWork(!!v)} />
                <Text size="2">I currently work here</Text>
              </label>
            </Flex>
          </Flex>

          <Flex direction="column" gap="2">
            <Text size="2" weight="bold">Location</Text>
            <TextField.Root size="3" value={location} onChange={(e) => setLocation(e.target.value)} placeholder="City, State, Country" />
          </Flex>

          <SingleChipRow title="Work Mode" options={WORK_MODE_OPTIONS} value={workMode} onChange={setWorkMode} />

          <Flex direction="column" gap="2">
            <Text size="2" weight="bold">Description</Text>
            <TextArea size="3" rows={4} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="What did you work on?" />
          </Flex>

          <Button size="3" mt="2" onClick={handleSave}>Save</Button>
        </Flex>
      </Flex>
    </PhoneShell>
  )
}
