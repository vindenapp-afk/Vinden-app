import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Flex, Text, Box, IconButton, Button, TextField, TextArea, Heading } from '@radix-ui/themes'
import { Cross2Icon, CheckIcon } from '@radix-ui/react-icons'
import PhoneShell from '../../components/PhoneShell.jsx'
import Chip from '../../components/Chip.jsx'
import { COMMUNITY_CATEGORIES, COMMUNITY_COVER_OPTIONS } from '../../data/mockData.js'
import { SELF_PROFILE } from '../../data/profileData.js'

const VISIBILITY_OPTIONS = [
  { id: 'public', label: 'Public', hint: 'Anyone can find and join this community.' },
  { id: 'private', label: 'Private', hint: 'People need to request to join.' },
]

const POSTING_OPTIONS = [
  { id: 'everyone', label: 'Everyone', hint: 'Any member can post.' },
  { id: 'approved', label: 'Approved Members', hint: 'Only members you approve can post.' },
  { id: 'admins', label: 'Only Admins', hint: 'Only you (and moderators) can post.' },
]

function slugify(name) {
  return name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '') || 'community'
}

export default function NewCommunityScreen({ profile, setProfile, communities, setCommunities }) {
  const navigate = useNavigate()
  const [name, setName] = useState('')
  const [categories, setCategories] = useState([])
  const [description, setDescription] = useState('')
  const [visibility, setVisibility] = useState('public')
  const [whoCanPost, setWhoCanPost] = useState('everyone')
  const [guidelines, setGuidelines] = useState('')

  const displayName = profile?.firstName
    ? `${profile.firstName} ${SELF_PROFILE.name.split(' ').slice(1).join(' ')}`.trim()
    : SELF_PROFILE.name

  const toggleCategory = (cat) => {
    setCategories((prev) => (prev.includes(cat) ? prev.filter((c) => c !== cat) : prev.length < 2 ? [...prev, cat] : prev))
  }

  const canCreate = name.trim().length > 0 && description.trim().length > 0

  const handleCreate = () => {
    if (!canCreate) return
    const base = slugify(name)
    let newId = base
    let n = 2
    while (communities.some((c) => c.id === newId)) {
      newId = `${base}-${n}`
      n += 1
    }
    const coverOption = COMMUNITY_COVER_OPTIONS[communities.length % COMMUNITY_COVER_OPTIONS.length]
    const createdDate = new Date().toLocaleString('en-US', { month: 'short', year: 'numeric' })

    const newCommunity = {
      id: newId,
      name: name.trim(),
      description: description.trim(),
      members: '1/1',
      memberCountLabel: '1 member',
      postsCountLabel: '0 posts',
      tags: categories,
      socialProof: 'Just you, for now',
      posts: '0',
      color: coverOption.color,
      cover: coverOption.cover,
      creatorId: 'me',
      createdDate,
      visibility,
      whoCanPost,
      membersList: [{ id: 'me', name: displayName, avatarColor: SELF_PROFILE.avatarColor, role: 'Admin' }],
      postIds: [],
      eventIds: [],
      customGuidelines: guidelines.trim() || null,
    }

    setCommunities((prev) => [...prev, newCommunity])
    setProfile((p) => ({ ...p, communities: [...(p?.communities || []), newId] }))
    navigate(`/community/${newId}`)
  }

  return (
    <PhoneShell>
      <Flex direction="column" style={{ flex: 1 }}>
        <Flex align="center" justify="between" px="4" py="3" flexShrink="0" style={{ borderBottom: '1px solid var(--gray-4)' }}>
          <IconButton variant="ghost" color="gray" onClick={() => navigate(-1)} aria-label="Close">
            <Cross2Icon width="20" height="20" />
          </IconButton>
          <Heading size="4">New Community</Heading>
          <Button size="2" disabled={!canCreate} onClick={handleCreate}>Create</Button>
        </Flex>

        <Flex direction="column" px="4" pt="4" pb="6" gap="5" style={{ flex: 1, overflowY: 'auto' }}>
          <Box>
            <Text size="2" weight="bold" style={{ display: 'block', marginBottom: 8 }}>Name</Text>
            <TextField.Root size="3" placeholder="e.g. Product Managers Guild" value={name} onChange={(e) => setName(e.target.value)} aria-label="Community name" />
          </Box>

          <Box>
            <Text size="2" weight="bold" style={{ display: 'block', marginBottom: 8 }}>Category <Text color="gray" weight="regular">(pick up to 2)</Text></Text>
            <Flex gap="2" wrap="wrap">
              {COMMUNITY_CATEGORIES.map((cat) => (
                <Chip key={cat} label={cat} selected={categories.includes(cat)} onClick={() => toggleCategory(cat)} />
              ))}
            </Flex>
          </Box>

          <Box>
            <Text size="2" weight="bold" style={{ display: 'block', marginBottom: 8 }}>Description</Text>
            <TextArea
              variant="soft"
              placeholder="What is this community about, and who is it for?"
              aria-label="Description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              style={{ minHeight: 90 }}
            />
          </Box>

          <Box>
            <Text size="2" weight="bold" style={{ display: 'block', marginBottom: 8 }}>Visibility</Text>
            <Flex direction="column" gap="2">
              {VISIBILITY_OPTIONS.map((opt) => (
                <Flex
                  key={opt.id}
                  align="center"
                  justify="between"
                  className="tap-target"
                  onClick={() => setVisibility(opt.id)}
                  style={{
                    border: visibility === opt.id ? '1px solid var(--accent-9)' : '1px solid var(--gray-6)',
                    borderRadius: 'var(--radius-3)',
                    padding: '10px 14px',
                  }}
                >
                  <Box>
                    <Text size="2" weight="medium" style={{ display: 'block' }}>{opt.label}</Text>
                    <Text size="1" color="gray">{opt.hint}</Text>
                  </Box>
                  {visibility === opt.id && <CheckIcon style={{ color: 'var(--accent-9)' }} />}
                </Flex>
              ))}
            </Flex>
          </Box>

          <Box>
            <Text size="2" weight="bold" style={{ display: 'block', marginBottom: 8 }}>Posting Access</Text>
            <Flex direction="column" gap="2">
              {POSTING_OPTIONS.map((opt) => (
                <Flex
                  key={opt.id}
                  align="center"
                  justify="between"
                  className="tap-target"
                  onClick={() => setWhoCanPost(opt.id)}
                  style={{
                    border: whoCanPost === opt.id ? '1px solid var(--accent-9)' : '1px solid var(--gray-6)',
                    borderRadius: 'var(--radius-3)',
                    padding: '10px 14px',
                  }}
                >
                  <Box>
                    <Text size="2" weight="medium" style={{ display: 'block' }}>{opt.label}</Text>
                    <Text size="1" color="gray">{opt.hint}</Text>
                  </Box>
                  {whoCanPost === opt.id && <CheckIcon style={{ color: 'var(--accent-9)' }} />}
                </Flex>
              ))}
            </Flex>
          </Box>

          <Box>
            <Text size="2" weight="bold" style={{ display: 'block', marginBottom: 8 }}>
              Guidelines <Text color="gray" weight="regular">(optional)</Text>
            </Text>
            <TextArea
              variant="soft"
              placeholder="Any specific rules for your community, beyond Hatch's defaults?"
              value={guidelines}
              onChange={(e) => setGuidelines(e.target.value)}
              style={{ minHeight: 70 }}
            />
          </Box>

          <Text size="1" color="gray">
            A profile icon, invited moderators, and member invites aren&apos;t part of this pass — you can start posting and inviting people to join right away.
          </Text>
        </Flex>
      </Flex>
    </PhoneShell>
  )
}
