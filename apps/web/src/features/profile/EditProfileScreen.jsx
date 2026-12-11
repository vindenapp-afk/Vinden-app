import { useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  AlertDialog,
  Flex,
  Text,
  Heading,
  IconButton,
  TextField,
  TextArea,
  Button,
  Box,
  Select,
} from '@radix-ui/themes'
import { ArrowLeftIcon, PlusIcon, Pencil1Icon, TrashIcon, CameraIcon, PersonIcon } from '@radix-ui/react-icons'
import PhoneShell from '../../components/PhoneShell.jsx'
import Chip from '../../components/Chip.jsx'
import QueryBoundary from '../../components/QueryBoundary.jsx'
import { useAuth } from '../../state/AuthProvider.jsx'
import { useProfile, useProfileMutations } from '../../services/profile.hooks.js'
import { dateRange } from '../../services/profile.js'
import { useMediaUpload } from '../../services/media.hooks.js'
import { goBack } from '../../utils/goBack.js'

const SOCIAL_PLATFORMS = ['linkedin', 'x', 'instagram', 'github']

function PhotoHeader({ user, m }) {
  const upload = useMediaUpload()
  const avatarRef = useRef(null)
  const coverRef = useRef(null)
  const [busy, setBusy] = useState(null) // 'avatar' | 'cover' | null
  const [err, setErr] = useState(null)

  const pick = (which) => (which === 'avatar' ? avatarRef : coverRef).current?.click()

  const onFile = (which) => async (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setErr(null)
    setBusy(which)
    try {
      const { mediaId, cdnUrl } = await upload.mutateAsync({
        file,
        kind: which === 'avatar' ? 'avatar' : 'cover_image',
      })
      await m.update.mutateAsync(
        which === 'avatar' ? { avatarMediaId: mediaId } : { coverImageUrl: cdnUrl },
      )
    } catch (e2) {
      setErr(e2?.message || 'Could not update that photo.')
    } finally {
      setBusy(null)
    }
  }

  return (
    <Box>
      <Box style={{ position: 'relative', height: 96, borderRadius: 'var(--radius-4)', overflow: 'hidden', background: user.coverImageUrl ? `center / cover no-repeat url(${JSON.stringify(user.coverImageUrl)})` : 'var(--accent-4)' }}>
        <IconButton size="2" variant="solid" color="gray" disabled={!!busy} onClick={() => pick('cover')} aria-label="Change cover photo" style={{ position: 'absolute', top: 8, right: 8, background: 'rgba(0,0,0,0.45)' }}>
          <CameraIcon />
        </IconButton>
      </Box>
      <Flex align="end" gap="3" style={{ marginTop: -28, paddingLeft: 4 }}>
        <Box style={{ position: 'relative', width: 64, height: 64 }}>
          <Flex align="center" justify="center" style={{ width: 64, height: 64, borderRadius: '50%', border: '3px solid var(--color-surface)', overflow: 'hidden', background: user.avatarUrl ? `center / cover no-repeat url(${JSON.stringify(user.avatarUrl)})` : 'var(--accent-9)' }}>
            {!user.avatarUrl && <PersonIcon width="24" height="24" style={{ color: 'white' }} />}
          </Flex>
          <IconButton size="1" variant="solid" disabled={!!busy} onClick={() => pick('avatar')} aria-label="Change profile photo" style={{ position: 'absolute', bottom: 0, right: 0 }}>
            <CameraIcon />
          </IconButton>
        </Box>
        {busy && <Text size="1" color="gray">Uploading {busy}…</Text>}
      </Flex>
      {err && <Text size="1" color="red">{err}</Text>}
      <input ref={avatarRef} type="file" accept="image/*" hidden onChange={onFile('avatar')} aria-label="Profile photo" />
      <input ref={coverRef} type="file" accept="image/*" hidden onChange={onFile('cover')} aria-label="Cover photo" />
    </Box>
  )
}

function Editor({ username }) {
  const navigate = useNavigate()
  const { data } = useProfile(username)
  const user = data.user
  const m = useProfileMutations(username)
  const { refresh } = useAuth()
  const [firstName, setFirstName] = useState(user.firstName ?? '')
  const [lastName, setLastName] = useState(user.lastName ?? '')
  const [nameError, setNameError] = useState('')

  const [headline, setHeadline] = useState(user.headline ?? '')
  const [pronouns, setPronouns] = useState(user.pronouns ?? '')
  const [location, setLocation] = useState(user.location ?? '')
  const [aboutMe, setAboutMe] = useState(user.aboutMe ?? '')
  const [newPlatform, setNewPlatform] = useState('linkedin')
  const [newUrl, setNewUrl] = useState('')
  const [linkError, setLinkError] = useState(null)
  // Row waiting for the remove confirmation: { kind, id, label }.
  const [removing, setRemoving] = useState(null)
  const [removeError, setRemoveError] = useState(null)

  const skills = (user.skills ?? []).map((s) => (typeof s === 'string' ? s : s.skill)).filter(Boolean)
  const links = user.socialLinks ?? []
  const usedPlatforms = new Set(links.map((l) => String(l.platform).toLowerCase()))
  const platformOptions = SOCIAL_PLATFORMS.filter((p) => !usedPlatforms.has(p))

  const saveBasics = () => {
    if (!firstName.trim()) { setNameError('Enter your first name.'); return }
    setNameError('')
    m.update.mutate(
      {
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        // An empty string clears the field; undefined would leave the old value.
        headline: headline.trim(),
        pronouns: pronouns.trim(),
        location: location.trim(),
        aboutMe: aboutMe.trim(),
      },
      { onSuccess: async () => { await refresh().catch(() => {}); goBack(navigate) } },
    )
  }

  const removeMutation = removing?.kind === 'education' ? m.deleteEducation : m.deleteExperience
  const removePending = removeMutation.isPending
  const confirmRemove = () => {
    if (!removing) return
    setRemoveError(null)
    removeMutation.mutate(removing.id, {
      onSuccess: () => setRemoving(null),
      onError: (err) => setRemoveError(err?.message || `Could not remove this ${removing.kind}.`),
    })
  }

  const addLink = () => {
    const raw = newUrl.trim()
    if (!raw) return
    const url = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`
    let valid = false
    try {
      const u = new URL(url)
      valid = u.hostname.includes('.') && !/\s/.test(raw)
    } catch {
      valid = false
    }
    if (!valid) {
      setLinkError('Enter a valid profile URL, e.g. linkedin.com/in/yourname')
      return
    }
    setLinkError(null)
    m.addSocialLink.mutate(
      { platform: newPlatform, url },
      {
        onSuccess: () => setNewUrl(''),
        onError: (err) => setLinkError(err?.message || 'Could not add that link.'),
      },
    )
  }

  return (
    <Flex direction="column" px="5" gap="6">
      <PhotoHeader user={user} m={m} />
      <Flex direction="column" gap="2">
        <Text size="2" weight="bold">First name</Text>
        <TextField.Root value={firstName} maxLength={100} onChange={(e) => setFirstName(e.target.value)} aria-label="First name" />
        <Text size="2" weight="bold">Last name</Text>
        <TextField.Root value={lastName} maxLength={100} onChange={(e) => setLastName(e.target.value)} aria-label="Last name" />
        {nameError && <Text color="red" role="alert">{nameError}</Text>}
      </Flex>

      <Flex direction="column" gap="2">
        <Text size="2" weight="bold">Headline</Text>
        <TextField.Root size="3" value={headline} maxLength={100} onChange={(e) => setHeadline(e.target.value)} placeholder="e.g. Product Designer at Acme" aria-label="Headline" />
      </Flex>

      <Flex direction="column" gap="2">
        <Text size="2" weight="bold">Pronouns</Text>
        <TextField.Root size="3" value={pronouns} maxLength={50} onChange={(e) => setPronouns(e.target.value)} placeholder="e.g. she/her" aria-label="Pronouns" />
      </Flex>

      <Flex direction="column" gap="2">
        <Text size="2" weight="bold">Location</Text>
        <TextField.Root size="3" value={location} maxLength={100} onChange={(e) => setLocation(e.target.value)} aria-label="Location" />
      </Flex>

      <Flex direction="column" gap="2">
        <Text size="2" weight="bold">About Me</Text>
        <TextArea size="3" value={aboutMe} rows={4} maxLength={1500} onChange={(e) => setAboutMe(e.target.value)} aria-label="About Me" />
      </Flex>

      <Flex direction="column" gap="3">
        <Flex align="center" justify="between">
          <Heading as="h2" size="4">Experience</Heading>
          <IconButton size="1" variant="soft" onClick={() => navigate('/profile/edit/experience')} aria-label="Add experience">
            <PlusIcon />
          </IconButton>
        </Flex>
        {(user.experiences ?? []).map((e) => (
          <Flex key={e.id} align="center" justify="between" gap="3">
            <Box style={{ minWidth: 0 }}>
              <Text size="2" weight="bold" style={{ display: 'block' }}>{e.jobTitle}</Text>
              <Text size="1" color="gray">
                {[e.company, dateRange(e.startDate, e.endDate, e.isCurrent)].filter(Boolean).join(' · ')}
              </Text>
            </Box>
            <IconButton size="1" variant="ghost" color="red" onClick={() => setRemoving({ kind: 'experience', id: e.id, label: e.jobTitle })} aria-label="Remove experience">
              <TrashIcon />
            </IconButton>
          </Flex>
        ))}
      </Flex>

      <Flex direction="column" gap="3">
        <Flex align="center" justify="between">
          <Heading as="h2" size="4">Education</Heading>
          <IconButton size="1" variant="soft" onClick={() => navigate('/profile/edit/education')} aria-label="Add education">
            <PlusIcon />
          </IconButton>
        </Flex>
        {(user.educations ?? []).map((e) => (
          <Flex key={e.id} align="center" justify="between" gap="3">
            <Box style={{ minWidth: 0 }}>
              <Text size="2" weight="bold" style={{ display: 'block' }}>{e.institution}</Text>
              <Text size="1" color="gray">
                {[e.degree, e.course].filter(Boolean).join(' · ')}
              </Text>
            </Box>
            <IconButton size="1" variant="ghost" color="red" onClick={() => setRemoving({ kind: 'education', id: e.id, label: e.institution })} aria-label="Remove education">
              <TrashIcon />
            </IconButton>
          </Flex>
        ))}
      </Flex>

      <Flex direction="column" gap="3">
        <Flex align="center" justify="between">
          <Heading as="h2" size="4">Skills</Heading>
          <IconButton size="1" variant="soft" onClick={() => navigate('/profile/edit/skills')} aria-label="Edit skills">
            <Pencil1Icon />
          </IconButton>
        </Flex>
        <Flex gap="2" wrap="wrap">
          {skills.length === 0 ? <Text size="2" color="gray">None yet.</Text> : skills.map((s) => <Chip key={s} label={s} selected={false} />)}
        </Flex>
      </Flex>

      <Flex direction="column" gap="3">
        <Heading as="h2" size="4">Social Links</Heading>
        {links.map((l) => (
          <Flex key={l.platform} align="center" justify="between" gap="2">
            <Box style={{ minWidth: 0 }}>
              <Text size="1" color="gray" style={{ textTransform: 'capitalize', display: 'block' }}>{l.platform}</Text>
              <Text size="2" style={{ color: 'var(--accent-9)' }}>{l.url}</Text>
            </Box>
            <IconButton size="1" variant="ghost" color="red" onClick={() => m.deleteSocialLink.mutate(l.platform)} aria-label={`Remove ${l.platform}`}>
              <TrashIcon />
            </IconButton>
          </Flex>
        ))}
        {platformOptions.length > 0 && (
          <Flex gap="2" align="center">
            <Select.Root value={newPlatform} onValueChange={setNewPlatform}>
              <Select.Trigger aria-label="Platform" />
              <Select.Content>
                {platformOptions.map((p) => (
                  <Select.Item key={p} value={p} style={{ textTransform: 'capitalize' }}>{p}</Select.Item>
                ))}
              </Select.Content>
            </Select.Root>
            <TextField.Root size="2" placeholder="profile URL" aria-label="Profile URL" aria-invalid={!!linkError} value={newUrl} onChange={(e) => { setNewUrl(e.target.value); setLinkError(null) }} style={{ flex: 1 }} />
            <Button size="2" variant="soft" disabled={!newUrl.trim() || m.addSocialLink.isPending} onClick={addLink}>Add</Button>
          </Flex>
        )}
        {linkError && <Text size="1" color="red" role="alert">{linkError}</Text>}
      </Flex>

      <Button size="3" mt="2" disabled={m.update.isPending} onClick={saveBasics}>
        {m.update.isPending ? 'Saving…' : 'Save Changes'}
      </Button>

      <AlertDialog.Root
        open={!!removing}
        onOpenChange={(open) => {
          if (!open) {
            setRemoving(null)
            setRemoveError(null)
          }
        }}
      >
        <AlertDialog.Content maxWidth="400px">
          <AlertDialog.Title>Remove this {removing?.kind ?? 'item'}?</AlertDialog.Title>
          <AlertDialog.Description size="2">
            {removing?.label ? `"${removing.label}" is` : 'It is'} removed from your profile.
          </AlertDialog.Description>
          {removeError && <Text as="p" size="2" color="red" role="alert" mt="2">{removeError}</Text>}
          <Flex gap="3" mt="4" justify="end">
            <AlertDialog.Cancel>
              <Button variant="soft" color="gray">Cancel</Button>
            </AlertDialog.Cancel>
            <Button color="red" disabled={removePending} onClick={confirmRemove}>
              {removePending ? 'Removing…' : 'Remove'}
            </Button>
          </Flex>
        </AlertDialog.Content>
      </AlertDialog.Root>
    </Flex>
  )
}

export default function EditProfileScreen() {
  const navigate = useNavigate()
  const { user } = useAuth()

  return (
    <PhoneShell>
      <Flex direction="column" pb="6">
        <Flex align="center" gap="3" px="5" py="3" flexShrink="0">
          <IconButton variant="ghost" color="gray" onClick={() => goBack(navigate)} aria-label="Back">
            <ArrowLeftIcon width="20" height="20" />
          </IconButton>
          <Heading size="5">Edit Profile</Heading>
        </Flex>
        {user?.username ? (
          <QueryBoundary>
            <Editor username={user.username} />
          </QueryBoundary>
        ) : (
          <Text size="2" color="gray" px="5">Finish onboarding to edit your profile.</Text>
        )}
      </Flex>
    </PhoneShell>
  )
}
