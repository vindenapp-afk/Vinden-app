import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Flex, Text, Heading, IconButton, TextField, Button, Box } from '@radix-ui/themes'
import { ArrowLeftIcon, MagnifyingGlassIcon } from '@radix-ui/react-icons'
import PhoneShell from '../../components/PhoneShell.jsx'
import Chip from '../../components/Chip.jsx'
import QueryBoundary from '../../components/QueryBoundary.jsx'
import { SKILL_OPTIONS } from '../../data/settingsData.js'
import { useAuth } from '../../state/AuthProvider.jsx'
import { useProfile, useProfileMutations } from '../../services/profile.hooks.js'
import { goBack } from '../../utils/goBack.js'

function SkillPicker({ username }) {
  const navigate = useNavigate()
  const { data } = useProfile(username)
  const { addSkill, deleteSkill } = useProfileMutations(username)
  const [search, setSearch] = useState('')
  const [custom, setCustom] = useState('')

  const selected = (data.user.skills ?? []).map((s) => (typeof s === 'string' ? s : s.skill)).filter(Boolean)
  const busy = addSkill.isPending || deleteSkill.isPending

  const toggle = (skill) => {
    if (busy) return
    if (selected.includes(skill)) deleteSkill.mutate(skill)
    else addSkill.mutate(skill)
  }

  const addCustom = () => {
    const s = custom.trim()
    if (!s || selected.includes(s) || busy) return
    addSkill.mutate(s)
    setCustom('')
  }

  const options = Array.from(new Set([...SKILL_OPTIONS, ...selected]))
  const visible = options.filter((s) => s.toLowerCase().includes(search.toLowerCase()))

  return (
    <Flex direction="column" px="5" gap="4" style={{ flex: 1 }}>
      <TextField.Root
        size="3"
        placeholder="Search skills"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
      >
        <TextField.Slot>
          <MagnifyingGlassIcon />
        </TextField.Slot>
      </TextField.Root>

      <Flex gap="2">
        <TextField.Root
          size="2"
          placeholder="Add a skill not listed"
          value={custom}
          onChange={(e) => setCustom(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && addCustom()}
          style={{ flex: 1 }}
        />
        <Button size="2" variant="soft" disabled={!custom.trim() || busy} onClick={addCustom}>Add</Button>
      </Flex>

      <Flex gap="2" wrap="wrap">
        {visible.map((s) => (
          <Chip key={s} label={s} selected={selected.includes(s)} onClick={() => toggle(s)} />
        ))}
      </Flex>

      <Box pt="2">
        <Button size="3" style={{ width: '100%' }} onClick={() => goBack(navigate)}>Done</Button>
      </Box>
    </Flex>
  )
}

export default function EditSkillsScreen() {
  const navigate = useNavigate()
  const { user } = useAuth()

  return (
    <PhoneShell>
      <Flex direction="column" pb="6" style={{ flex: 1 }}>
        <Flex align="center" gap="3" px="5" py="3" flexShrink="0">
          <IconButton variant="ghost" color="gray" onClick={() => goBack(navigate)} aria-label="Back">
            <ArrowLeftIcon width="20" height="20" />
          </IconButton>
          <Heading size="5">Edit Skills</Heading>
        </Flex>
        {user?.username ? (
          <QueryBoundary>
            <SkillPicker username={user.username} />
          </QueryBoundary>
        ) : (
          <Text size="2" color="gray" px="5">Finish onboarding to edit your profile.</Text>
        )}
      </Flex>
    </PhoneShell>
  )
}
