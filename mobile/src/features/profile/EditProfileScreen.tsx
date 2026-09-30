import { useState } from 'react'
import { Image, ScrollView } from 'react-native'
import { router } from 'expo-router'
import { Box, Text, Avatar, IconButton, TextField, TextArea, Button, Tag, Select } from '@hatch/ui'
import { QueryBoundary } from '../../components/QueryBoundary'
import { useAuth } from '../../state/AuthProvider'
import { useProfile, useProfileMutations } from '../../services/profile.hooks'
import { dateRange } from '../../services/profile'
import { useMediaUpload } from '../../services/media.hooks'
import { pickImage } from '../../utils/pickImage'

const SOCIAL_PLATFORMS = ['linkedin', 'x', 'instagram', 'github']

function PhotoHeader({ user, m }: { user: any; m: ReturnType<typeof useProfileMutations> }) {
  const upload = useMediaUpload()
  const [busy, setBusy] = useState<'avatar' | 'cover' | null>(null)
  const [err, setErr] = useState('')
  const name = [user.firstName, user.lastName].filter(Boolean).join(' ')

  const change = async (which: 'avatar' | 'cover') => {
    setErr('')
    try {
      const picked = await pickImage({ aspect: which === 'avatar' ? [1, 1] : [3, 1] })
      if (!picked) return
      setBusy(which)
      const { mediaId, cdnUrl } = await upload.mutateAsync({ file: picked.blob, kind: which === 'avatar' ? 'avatar' : 'cover_image' })
      await m.update.mutateAsync(which === 'avatar' ? { avatarMediaId: mediaId } : { coverImageUrl: cdnUrl })
    } catch (e: any) {
      setErr(e?.message || 'Could not update that photo.')
    } finally {
      setBusy(null)
    }
  }

  return (
    <Box gap={2}>
      <Box style={{ height: 110, borderRadius: 16, overflow: 'hidden', backgroundColor: 'rgba(41,119,255,0.15)' }}>
        {user.coverImageUrl ? <Image source={{ uri: user.coverImageUrl }} accessibilityLabel="Cover photo" style={{ width: '100%', height: '100%' }} resizeMode="cover" /> : null}
        <Box style={{ position: 'absolute', top: 8, right: 8 }}>
          <IconButton name="edit" accessibilityLabel="Change cover photo" variant="solid" color="neutral" disabled={!!busy} onPress={() => change('cover')} />
        </Box>
      </Box>
      <Box flexDirection="row" alignItems="flex-end" gap={3} style={{ marginTop: -36, paddingLeft: 8 }}>
        <Avatar uri={user.avatarUrl ?? undefined} name={name} size="lg" />
        <IconButton name="edit" accessibilityLabel="Change profile photo" variant="soft" color="neutral" disabled={!!busy} onPress={() => change('avatar')} />
        {busy ? <Text variant="caption" color="textMuted">Uploading {busy}…</Text> : null}
      </Box>
      {err ? <Text variant="caption" color="dangerText">{err}</Text> : null}
    </Box>
  )
}

// Port of frontend/src/features/profile/EditProfileScreen.jsx.
function Editor({ username }: { username: string }) {
  const { data } = useProfile(username)
  const user = data.user
  const m = useProfileMutations(username)

  const [headline, setHeadline] = useState(user.headline ?? '')
  const [pronouns, setPronouns] = useState(user.pronouns ?? '')
  const [location, setLocation] = useState(user.location ?? '')
  const [aboutMe, setAboutMe] = useState(user.aboutMe ?? '')
  const [newPlatform, setNewPlatform] = useState('linkedin')
  const [newUrl, setNewUrl] = useState('')

  const skills: string[] = (user.skills ?? []).map((s: any) => (typeof s === 'string' ? s : s.skill)).filter(Boolean)
  const links: { platform: string; url: string }[] = user.socialLinks ?? []
  const usedPlatforms = new Set(links.map((l) => String(l.platform).toLowerCase()))
  const platformOptions = SOCIAL_PLATFORMS.filter((p) => !usedPlatforms.has(p))

  const saveBasics = () => {
    m.update.mutate(
      {
        headline: headline.trim() || undefined,
        pronouns: pronouns.trim() || undefined,
        location: location.trim() || undefined,
        aboutMe: aboutMe.trim() || undefined,
      },
      { onSuccess: () => router.back() },
    )
  }

  const addLink = () => {
    const url = newUrl.trim()
    if (!url) return
    m.addSocialLink.mutate(
      { platform: newPlatform, url: url.startsWith('http') ? url : `https://${url}` },
      { onSuccess: () => setNewUrl('') },
    )
  }

  return (
    <Box paddingHorizontal={5} gap={6}>
      <PhotoHeader user={user} m={m} />

      <Box gap={2}>
        <Text variant="label">Headline</Text>
        <TextField size={3} value={headline} maxLength={100} onChangeText={setHeadline} placeholder="e.g. Product Designer at Acme" />
      </Box>

      <Box gap={2}>
        <Text variant="label">Pronouns</Text>
        <TextField size={3} value={pronouns} maxLength={50} onChangeText={setPronouns} placeholder="e.g. she/her" />
      </Box>

      <Box gap={2}>
        <Text variant="label">Location</Text>
        <TextField size={3} value={location} maxLength={100} onChangeText={setLocation} />
      </Box>

      <Box gap={2}>
        <Text variant="label">About Me</Text>
        <TextArea size={3} value={aboutMe} maxLength={1500} onChangeText={setAboutMe} />
      </Box>

      <Box gap={3}>
        <Box flexDirection="row" alignItems="center" justifyContent="space-between">
          <Text variant="title">Experience</Text>
          <IconButton name="plus" accessibilityLabel="Add experience" variant="soft" color="neutral" onPress={() => router.push('/profile/edit/experience')} />
        </Box>
        {(user.experiences ?? []).map((e: any) => (
          <Box key={e.id} flexDirection="row" alignItems="center" justifyContent="space-between" gap={3}>
            <Box flex={1}>
              <Text variant="bodyStrong">{e.jobTitle}</Text>
              <Text variant="caption" color="textMuted">{[e.company, dateRange(e.startDate, e.endDate, e.isCurrent)].filter(Boolean).join(' · ')}</Text>
            </Box>
            <IconButton name="trash" accessibilityLabel="Remove experience" variant="ghost" color="error" onPress={() => m.deleteExperience.mutate(e.id)} />
          </Box>
        ))}
      </Box>

      <Box gap={3}>
        <Box flexDirection="row" alignItems="center" justifyContent="space-between">
          <Text variant="title">Education</Text>
          <IconButton name="plus" accessibilityLabel="Add education" variant="soft" color="neutral" onPress={() => router.push('/profile/edit/education')} />
        </Box>
        {(user.educations ?? []).map((e: any) => (
          <Box key={e.id} flexDirection="row" alignItems="center" justifyContent="space-between" gap={3}>
            <Box flex={1}>
              <Text variant="bodyStrong">{e.institution}</Text>
              <Text variant="caption" color="textMuted">{[e.degree, e.course].filter(Boolean).join(' · ')}</Text>
            </Box>
            <IconButton name="trash" accessibilityLabel="Remove education" variant="ghost" color="error" onPress={() => m.deleteEducation.mutate(e.id)} />
          </Box>
        ))}
      </Box>

      <Box gap={3}>
        <Box flexDirection="row" alignItems="center" justifyContent="space-between">
          <Text variant="title">Skills</Text>
          <IconButton name="edit" accessibilityLabel="Edit skills" variant="soft" color="neutral" onPress={() => router.push('/profile/edit/skills')} />
        </Box>
        <Box flexDirection="row" flexWrap="wrap" gap={2}>
          {skills.length === 0 ? <Text variant="body" color="textMuted">None yet.</Text> : skills.map((s) => <Tag key={s}>{s}</Tag>)}
        </Box>
      </Box>

      <Box gap={3}>
        <Text variant="title">Social Links</Text>
        {links.map((l) => (
          <Box key={l.platform} flexDirection="row" alignItems="center" justifyContent="space-between" gap={2}>
            <Box flex={1}>
              <Text variant="caption" color="textMuted" style={{ textTransform: 'capitalize' }}>{l.platform}</Text>
              <Text variant="body" color="accentText">{l.url}</Text>
            </Box>
            <IconButton name="trash" accessibilityLabel={`Remove ${l.platform}`} variant="ghost" color="error" onPress={() => m.deleteSocialLink.mutate(l.platform)} />
          </Box>
        ))}
        {platformOptions.length > 0 && (
          <Box flexDirection="row" gap={2} alignItems="center">
            <Select value={newPlatform} onValueChange={setNewPlatform} options={platformOptions.map((p) => ({ value: p, label: p }))} />
            <Box flex={1}>
              <TextField size={2} placeholder="profile URL" value={newUrl} onChangeText={setNewUrl} />
            </Box>
            <Button size={2} variant="soft" color="neutral" disabled={!newUrl.trim() || m.addSocialLink.isPending} onPress={addLink}>Add</Button>
          </Box>
        )}
      </Box>

      <Button size={4} disabled={m.update.isPending} onPress={saveBasics}>
        {m.update.isPending ? 'Saving…' : 'Save Changes'}
      </Button>
    </Box>
  )
}

export default function EditProfileScreen() {
  const { user } = useAuth()

  return (
    <ScrollView style={{ flex: 1, backgroundColor: 'white' }} contentContainerStyle={{ paddingBottom: 48 }}>
      <Box flexDirection="row" alignItems="center" gap={3} paddingHorizontal={5} paddingVertical={3}>
        <IconButton name="arrowLeft" accessibilityLabel="Back" variant="ghost" color="neutral" onPress={() => router.back()} />
        <Text variant="heading">Edit Profile</Text>
      </Box>
      {user?.username ? (
        <QueryBoundary>
          <Editor username={user.username} />
        </QueryBoundary>
      ) : (
        <Text variant="body" color="textMuted" style={{ paddingHorizontal: 20 }}>Finish onboarding to edit your profile.</Text>
      )}
    </ScrollView>
  )
}
