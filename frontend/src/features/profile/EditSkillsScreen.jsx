import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Flex, Text, Heading, IconButton, TextField, Button, Box } from '@radix-ui/themes'
import { ArrowLeftIcon, MagnifyingGlassIcon, PersonIcon } from '@radix-ui/react-icons'
import PhoneShell from '../../components/PhoneShell.jsx'
import Chip from '../../components/Chip.jsx'
import { SELF_PROFILE } from '../../data/profileData.js'
import { SKILL_OPTIONS } from '../../data/settingsData.js'

// Figma's Edit Skills frame: the shared read-only profile header, a search
// field, and a toggle-chip grid — mirrors the multi-select chip pattern
// used across the app (see JobPreferencesScreen) rather than the old
// free-text add/remove field this screen replaces.
export default function EditSkillsScreen({ skills, setSkills }) {
  const navigate = useNavigate()
  const [search, setSearch] = useState('')
  const [selected, setSelected] = useState(skills || [])

  const toggle = (skill) => setSelected((prev) => (prev.includes(skill) ? prev.filter((s) => s !== skill) : [...prev, skill]))

  const allOptions = Array.from(new Set([...SKILL_OPTIONS, ...selected]))
  const visible = allOptions.filter((s) => s.toLowerCase().includes(search.toLowerCase()))

  const handleSave = () => {
    setSkills(selected)
    navigate(-1)
  }

  return (
    <PhoneShell>
      <Flex direction="column" pb="6" style={{ flex: 1 }}>
        <Flex align="center" gap="3" px="5" py="3" flexShrink="0">
          <IconButton variant="ghost" color="gray" onClick={() => navigate(-1)} aria-label="Back">
            <ArrowLeftIcon width="20" height="20" />
          </IconButton>
          <Heading size="5">Edit Skills</Heading>
        </Flex>

        <Flex align="center" gap="3" px="5" pb="4">
          <Flex align="center" justify="center" style={{ width: 44, height: 44, borderRadius: '50%', background: SELF_PROFILE.avatarColor, flexShrink: 0 }}>
            <PersonIcon width="20" height="20" style={{ color: 'white' }} />
          </Flex>
          <Box style={{ minWidth: 0 }}>
            <Text size="2" weight="bold" style={{ display: 'block' }}>{SELF_PROFILE.name}</Text>
            <Text size="1" color="gray" style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {SELF_PROFILE.roleLine}
            </Text>
            <Text size="1" color="gray">{SELF_PROFILE.location}</Text>
          </Box>
        </Flex>

        <Flex direction="column" px="5" gap="4" style={{ flex: 1 }}>
          <TextField.Root size="3" placeholder="Search Skills" value={search} onChange={(e) => setSearch(e.target.value)}>
            <TextField.Slot>
              <MagnifyingGlassIcon />
            </TextField.Slot>
          </TextField.Root>

          <Flex gap="2" wrap="wrap">
            {visible.map((s) => (
              <Chip key={s} label={s} selected={selected.includes(s)} onClick={() => toggle(s)} />
            ))}
          </Flex>
        </Flex>

        <Box px="5" pt="4">
          <Button size="3" style={{ width: '100%' }} onClick={handleSave}>Save</Button>
        </Box>
      </Flex>
    </PhoneShell>
  )
}
