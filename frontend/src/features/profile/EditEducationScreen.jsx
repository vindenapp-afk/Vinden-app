import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Flex, Text, Heading, IconButton, TextField, TextArea, Button, Checkbox } from '@radix-ui/themes'
import { ArrowLeftIcon, TrashIcon } from '@radix-ui/react-icons'
import PhoneShell from '../../components/PhoneShell.jsx'
import Chip from '../../components/Chip.jsx'
import { PROGRAM_TYPE_OPTIONS } from '../../data/settingsData.js'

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

// Figma's Edit Education frame. The existing data model stores a single
// combined `degree` string ("Degree Type · Field of Study") rather than
// separate fields — this form splits that apart for editing and re-joins
// it on save so ProfileScreen/EditProfileScreen keep reading one string.
// Location and Program Type are captured here for parity with Figma but,
// since the shipped About tab never rendered a location for education
// entries, they're stored on the entry without changing that display.
export default function EditEducationScreen({ education, setEducation }) {
  const navigate = useNavigate()
  const { index } = useParams()
  // A stale deep link (e.g. browser back to /profile/edit/education/2
  // after that entry was deleted) shouldn't silently show a blank "Edit"
  // form that no-ops on save — treat an out-of-range index the same as
  // "no index", which falls through to the already-built "Add Education"
  // flow instead.
  const existing = index !== undefined ? education[Number(index)] : undefined
  const isEditing = existing !== undefined

  const [degreeType, fieldOfStudy] = (() => {
    if (!existing?.degree) return ['', '']
    const parts = existing.degree.split(' · ')
    return parts.length > 1 ? [parts[0], parts.slice(1).join(' · ')] : [existing.degree, '']
  })()

  const [school, setSchool] = useState(existing?.school || '')
  const [degree, setDegree] = useState(degreeType)
  const [field, setField] = useState(fieldOfStudy)
  const [duration, setDuration] = useState(existing?.duration || '')
  const [currentlyStudy, setCurrentlyStudy] = useState(existing ? /present/i.test(existing.duration || '') : false)
  const [location, setLocation] = useState(existing?.location || '')
  const [programType, setProgramType] = useState(existing?.programType || PROGRAM_TYPE_OPTIONS[0])
  const [description, setDescription] = useState(existing?.description || '')

  const handleSave = () => {
    const entry = {
      school: school.trim() || 'Untitled School',
      degree: [degree.trim(), field.trim()].filter(Boolean).join(' · '),
      duration: duration.trim() || (currentlyStudy ? 'Present' : ''),
      location: location.trim(),
      programType,
      description: description.trim(),
    }
    setEducation((prev) => (isEditing ? prev.map((e, i) => (i === Number(index) ? entry : e)) : [...prev, entry]))
    navigate(-1)
  }

  const handleRemove = () => {
    setEducation((prev) => prev.filter((_, i) => i !== Number(index)))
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
            <Heading size="5">{isEditing ? 'Edit Education' : 'Add Education'}</Heading>
          </Flex>
          {isEditing && (
            <IconButton variant="ghost" color="red" onClick={handleRemove} aria-label="Remove education">
              <TrashIcon />
            </IconButton>
          )}
        </Flex>

        <Flex direction="column" px="5" gap="5">
          <Flex direction="column" gap="2">
            <Text size="2" weight="bold">School / College / University Name</Text>
            <TextField.Root size="3" value={school} onChange={(e) => setSchool(e.target.value)} placeholder="e.g. Creative Arts Academy" />
          </Flex>

          <Flex direction="column" gap="2">
            <Text size="2" weight="bold">Degree</Text>
            <TextField.Root size="3" value={degree} onChange={(e) => setDegree(e.target.value)} placeholder="e.g. Master's Degree" />
          </Flex>

          <Flex direction="column" gap="2">
            <Text size="2" weight="bold">Field of Study</Text>
            <TextField.Root size="3" value={field} onChange={(e) => setField(e.target.value)} placeholder="e.g. User Experience Design" />
          </Flex>

          <Flex direction="column" gap="2">
            <Text size="2" weight="bold">Duration</Text>
            <TextField.Root size="3" value={duration} onChange={(e) => setDuration(e.target.value)} placeholder="e.g. Mar 2024 - Present" />
            <Flex align="center" gap="2" asChild>
              <label>
                <Checkbox checked={currentlyStudy} onCheckedChange={(v) => setCurrentlyStudy(!!v)} />
                <Text size="2">I currently study here</Text>
              </label>
            </Flex>
          </Flex>

          <Flex direction="column" gap="2">
            <Text size="2" weight="bold">Location</Text>
            <TextField.Root size="3" value={location} onChange={(e) => setLocation(e.target.value)} placeholder="City, State, Country" />
          </Flex>

          <SingleChipRow title="Program Type" options={PROGRAM_TYPE_OPTIONS} value={programType} onChange={setProgramType} />

          <Flex direction="column" gap="2">
            <Text size="2" weight="bold">Description</Text>
            <TextArea size="3" rows={4} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="What did you study?" />
          </Flex>

          <Button size="3" mt="2" onClick={handleSave}>Save</Button>
        </Flex>
      </Flex>
    </PhoneShell>
  )
}
