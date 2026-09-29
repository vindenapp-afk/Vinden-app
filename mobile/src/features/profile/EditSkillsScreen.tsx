import { useState } from 'react'
import { ScrollView } from 'react-native'
import { router } from 'expo-router'
import { Box, Text, IconButton, TextField, Button, Tag } from '@hatch/ui'
import { QueryBoundary } from '../../components/QueryBoundary'
import { useAuth } from '../../state/AuthProvider'
import { useProfile, useProfileMutations } from '../../services/profile.hooks'
import { SKILL_OPTIONS } from '../../data/settingsData'

function SkillPicker({ username }: { username: string }) {
  const { data } = useProfile(username)
  const { addSkill, deleteSkill } = useProfileMutations(username)
  const [search, setSearch] = useState('')
  const [custom, setCustom] = useState('')

  const selected: string[] = (data.user.skills ?? []).map((s: any) => (typeof s === 'string' ? s : s.skill)).filter(Boolean)
  const busy = addSkill.isPending || deleteSkill.isPending

  const toggle = (skill: string) => {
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
    <Box paddingHorizontal={5} gap={4} flex={1}>
      <TextField size={3} placeholder="Search skills" value={search} onChangeText={setSearch} />

      <Box flexDirection="row" gap={2}>
        <Box flex={1}>
          <TextField size={2} placeholder="Add a skill not listed" value={custom} onChangeText={setCustom} onSubmitEditing={addCustom} />
        </Box>
        <Button size={2} variant="soft" color="neutral" disabled={!custom.trim() || busy} onPress={addCustom}>Add</Button>
      </Box>

      <Box flexDirection="row" flexWrap="wrap" gap={2}>
        {visible.map((s) => (
          <Tag key={s} selected={selected.includes(s)} onPress={() => toggle(s)}>{s}</Tag>
        ))}
      </Box>

      <Box paddingTop={2}>
        <Button size={4} onPress={() => router.back()}>Done</Button>
      </Box>
    </Box>
  )
}

// Port of frontend/src/features/profile/EditSkillsScreen.jsx.
export default function EditSkillsScreen() {
  const { user } = useAuth()

  return (
    <ScrollView style={{ flex: 1, backgroundColor: 'white' }} contentContainerStyle={{ paddingBottom: 48, flexGrow: 1 }}>
      <Box flexDirection="row" alignItems="center" gap={3} paddingHorizontal={5} paddingVertical={3}>
        <IconButton name="arrowLeft" accessibilityLabel="Back" variant="ghost" color="neutral" onPress={() => router.back()} />
        <Text variant="heading">Edit Skills</Text>
      </Box>
      {user?.username ? (
        <QueryBoundary>
          <SkillPicker username={user.username} />
        </QueryBoundary>
      ) : (
        <Text variant="body" color="textMuted" style={{ paddingHorizontal: 20 }}>Finish onboarding to edit your profile.</Text>
      )}
    </ScrollView>
  )
}
