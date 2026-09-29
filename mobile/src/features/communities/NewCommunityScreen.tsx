import { useState } from 'react'
import { Pressable, ScrollView } from 'react-native'
import { router } from 'expo-router'
import { Box, Text, IconButton, Button, TextField, TextArea, Tag, Icon } from '@hatch/ui'
import { COMMUNITY_CATEGORIES, VISIBILITY_OPTIONS, POSTING_ACCESS_OPTIONS } from '../../services/communities'
import { useCreateCommunity } from '../../services/communities.hooks'

function OptionRow({ label, hint, selected, onPress }: { label: string; hint: string; selected: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress}>
      <Box flexDirection="row" alignItems="center" justifyContent="space-between" borderWidth={1} borderRadius={3} paddingHorizontal={4} paddingVertical={3} style={{ borderColor: selected ? '#2977ff' : 'rgba(0,0,0,0.12)' }}>
        <Box flex={1}>
          <Text variant="bodyStrong">{label}</Text>
          <Text variant="caption" color="textMuted">{hint}</Text>
        </Box>
        {selected ? <Icon name="check" size="sm" color="accent" /> : null}
      </Box>
    </Pressable>
  )
}

// Port of frontend/src/features/communities/NewCommunityScreen.jsx.
export default function NewCommunityScreen() {
  const create = useCreateCommunity()
  const [name, setName] = useState('')
  const [categories, setCategories] = useState<string[]>([])
  const [description, setDescription] = useState('')
  const [visibility, setVisibility] = useState('public')
  const [whoCanPost, setWhoCanPost] = useState('everyone')
  const [guidelines, setGuidelines] = useState('')
  const [error, setError] = useState('')

  const toggleCategory = (cat: string) => {
    setCategories((prev) => (prev.includes(cat) ? prev.filter((c) => c !== cat) : prev.length < 2 ? [...prev, cat] : prev))
  }

  const canCreate = name.trim().length > 0 && !create.isPending

  const handleCreate = () => {
    if (!canCreate) return
    setError('')
    const guidelineLines = guidelines.split('\n').map((l) => l.trim()).filter(Boolean).slice(0, 10)

    const body = {
      name: name.trim(),
      visibility,
      postingAccess: whoCanPost,
      ...(description.trim() ? { description: description.trim() } : {}),
      ...(categories[0] ? { category: categories[0] } : {}),
      ...(categories.length ? { tags: categories } : {}),
      ...(guidelineLines.length ? { guidelines: guidelineLines } : {}),
    }

    create.mutate(body, {
      onSuccess: (res: any) => {
        if (res?.communityId) router.replace(`/community/${res.communityId}`)
        else router.replace('/(tabs)/community' as any)
      },
      onError: (err: any) => setError(err?.message || 'Could not create the community.'),
    })
  }

  return (
    <Box flex={1} backgroundColor="bg">
      <Box flexDirection="row" alignItems="center" justifyContent="space-between" paddingHorizontal={4} paddingVertical={3} borderBottomWidth={1} style={{ borderColor: 'rgba(0,0,0,0.08)' }}>
        <IconButton name="close" accessibilityLabel="Close" variant="ghost" color="neutral" onPress={() => router.back()} />
        <Text variant="title">New Community</Text>
        <Button size={2} disabled={!canCreate} onPress={handleCreate}>
          {create.isPending ? 'Creating…' : 'Create'}
        </Button>
      </Box>

      <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 16, paddingBottom: 48, gap: 20 }}>
        {error ? <Text variant="caption" color="dangerText">{error}</Text> : null}

        <Box gap={2}>
          <Text variant="label">Name</Text>
          <TextField size={3} placeholder="e.g. Product Managers Guild" value={name} onChangeText={setName} />
        </Box>

        <Box gap={2}>
          <Text variant="label">Category (pick up to 2)</Text>
          <Box flexDirection="row" flexWrap="wrap" gap={2}>
            {COMMUNITY_CATEGORIES.map((cat) => (
              <Tag key={cat} selected={categories.includes(cat)} onPress={() => toggleCategory(cat)}>{cat}</Tag>
            ))}
          </Box>
        </Box>

        <Box gap={2}>
          <Text variant="label">Description</Text>
          <TextArea variant="soft" placeholder="What is this community about, and who is it for?" value={description} onChangeText={setDescription} />
        </Box>

        <Box gap={2}>
          <Text variant="label">Visibility</Text>
          <Box gap={2}>
            {VISIBILITY_OPTIONS.map((opt) => (
              <OptionRow key={opt.key} label={opt.label} hint={opt.hint} selected={visibility === opt.key} onPress={() => setVisibility(opt.key)} />
            ))}
          </Box>
        </Box>

        <Box gap={2}>
          <Text variant="label">Posting Access</Text>
          <Box gap={2}>
            {POSTING_ACCESS_OPTIONS.map((opt) => (
              <OptionRow key={opt.key} label={opt.label} hint={opt.hint} selected={whoCanPost === opt.key} onPress={() => setWhoCanPost(opt.key)} />
            ))}
          </Box>
        </Box>

        <Box gap={2}>
          <Text variant="label">Guidelines (optional, one per line)</Text>
          <TextArea variant="soft" placeholder={'Be respectful\nStay on topic\nNo spam or self-promotion'} value={guidelines} onChangeText={setGuidelines} />
        </Box>
      </ScrollView>
    </Box>
  )
}
