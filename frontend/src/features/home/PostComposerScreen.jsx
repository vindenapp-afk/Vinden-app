import { useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Flex, Text, Box, IconButton, TextArea, Button, Switch, TextField, Heading } from '@radix-ui/themes'
import { Cross2Icon, PersonIcon, ChevronDownIcon, MagnifyingGlassIcon, CheckIcon } from '@radix-ui/react-icons'
import { Image, Camera, MapPin, Sparkles, FileText, Link2 } from 'lucide-react'
import PhoneShell from '../../components/PhoneShell.jsx'
import BottomSheet from '../../components/BottomSheet.jsx'
import { SELF_PROFILE } from '../../data/profileData.js'
import { useCreatePost } from '../../services/content.hooks.js'
import { useJoinedCommunitiesList } from '../../services/communities.hooks.js'

// A handful of stock-photo-style gradients to stand in for a real image
// picker (frontend-only build, no file uploads / camera access).
const IMAGE_OPTIONS = [
  'linear-gradient(135deg,#F59E0B,#EF4444)',
  'linear-gradient(135deg,#374151,#111827)',
  'linear-gradient(135deg,#38BDF8,#1D4ED8)',
  'linear-gradient(135deg,#7C3AED,#DB2777)',
  'linear-gradient(135deg,#22C55E,#0EA5E9)',
]

function AudienceSheet({ open, onClose, everyone, setEveryone, communities, communityId, setCommunityId }) {
  const [query, setQuery] = useState('')
  const filtered = communities.filter((c) => c.name.toLowerCase().includes(query.toLowerCase()))
  const postToCommunity = communityId != null

  return (
    <BottomSheet open={open} onClose={onClose}>
      <Text size="5" weight="bold" style={{ display: 'block', marginBottom: 16 }}>Choose Where to Post</Text>

      <Flex align="center" justify="between" mb="4">
        <Flex align="center" gap="2">
          <Text size="3">🌐</Text>
          <Text size="3" weight="medium">{everyone ? 'Everyone' : 'Connections'}</Text>
        </Flex>
        <Switch checked={!everyone} onCheckedChange={(v) => setEveryone(!v)} aria-label="Restrict audience to connections" />
      </Flex>

      <Flex align="center" justify="between" mb="3">
        <Text size="3" weight="bold">Post to a community</Text>
        <Switch
          checked={postToCommunity}
          onCheckedChange={(v) => setCommunityId(v ? (communities[0]?.id ?? null) : null)}
          disabled={communities.length === 0}
          aria-label="Post to a community"
        />
      </Flex>

      {communities.length === 0 && (
        <Text size="1" color="gray">Join a community to post into it.</Text>
      )}

      {postToCommunity && communities.length > 0 && (
        <Flex direction="column" gap="1">
          <Box mb="2">
            <TextField.Root size="2" placeholder="Search communities" value={query} onChange={(e) => setQuery(e.target.value)}>
              <TextField.Slot>
                <MagnifyingGlassIcon />
              </TextField.Slot>
            </TextField.Root>
          </Box>
          {filtered.map((c) => {
            const checked = communityId === c.id
            return (
              <Flex key={c.id} align="center" justify="between" py="2" className="tap-target" onClick={() => setCommunityId(c.id)}>
                <Flex align="center" gap="3" style={{ minWidth: 0 }}>
                  <Box style={{ width: 36, height: 36, borderRadius: 'var(--radius-3)', background: c.cover, flexShrink: 0 }} />
                  <Box style={{ minWidth: 0 }}>
                    <Text size="2" weight="bold" style={{ display: 'block' }}>{c.name}</Text>
                    <Text size="1" color="gray" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', display: 'block', maxWidth: 220 }}>
                      {c.description}
                    </Text>
                  </Box>
                </Flex>
                <Box
                  style={{
                    width: 20,
                    height: 20,
                    borderRadius: '50%',
                    border: checked ? 'none' : '1px solid var(--gray-7)',
                    background: checked ? 'var(--accent-9)' : 'transparent',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  {checked && <CheckIcon style={{ color: 'white' }} width="14" height="14" />}
                </Box>
              </Flex>
            )
          })}
        </Flex>
      )}

      <Button size="3" mt="4" style={{ width: '100%' }} onClick={onClose}>Done</Button>
    </BottomSheet>
  )
}

export default function PostComposerScreen() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const createPost = useCreatePost()
  const { data: joinedCommunities = [] } = useJoinedCommunitiesList()
  const [text, setText] = useState('')
  const [error, setError] = useState('')
  const [image, setImage] = useState(null)
  const [location, setLocation] = useState(null)
  const [imagePickerOpen, setImagePickerOpen] = useState(false)
  const [audienceOpen, setAudienceOpen] = useState(false)
  const [everyone, setEveryone] = useState(true)
  // Preselect when arrived from a community ("New post" on /community/:id).
  const [communityId, setCommunityId] = useState(searchParams.get('community'))
  const [toolToast, setToolToast] = useState(null)

  const showToolToast = (message) => {
    setToolToast(message)
    setTimeout(() => setToolToast((current) => (current === message ? null : current)), 2000)
  }

  const targetCommunity = joinedCommunities.find((c) => c.id === communityId)
  const audienceLabel = targetCommunity
    ? targetCommunity.name
    : everyone ? 'Everyone' : 'Connections'

  const canPost = text.trim().length > 0 && !createPost.isPending

  const handlePost = () => {
    if (!canPost) return
    setError('')
    // Note: image is UI-only for now — it needs the media-upload pipeline.
    createPost.mutate(
      {
        postType: 'text',
        contentText: text.trim(),
        visibility: everyone ? 'everyone' : 'connections',
        ...(communityId ? { communityId } : {}),
        ...(location ? { location } : {}),
      },
      {
        onSuccess: () => navigate(communityId ? `/community/${communityId}` : '/home'),
        onError: (err) => setError(err?.message || 'Could not publish the post.'),
      },
    )
  }

  return (
    <PhoneShell>
      <Flex direction="column" style={{ flex: 1 }}>
        <Flex align="center" justify="between" px="4" py="3" flexShrink="0" style={{ borderBottom: '1px solid var(--gray-4)' }}>
          <IconButton variant="ghost" color="gray" onClick={() => navigate(-1)} aria-label="Close">
            <Cross2Icon width="20" height="20" />
          </IconButton>
          <Heading size="4">New Post</Heading>
          <Button size="2" disabled={!canPost} onClick={handlePost}>
            {createPost.isPending ? 'Posting…' : 'Post'}
          </Button>
        </Flex>

        {error && (
          <Box px="4" pt="2" flexShrink="0">
            <Text size="1" color="red">{error}</Text>
          </Box>
        )}

        <Flex direction="column" px="4" pt="4" gap="3" style={{ flex: 1 }}>
          <Flex gap="3">
            <Flex
              align="center"
              justify="center"
              style={{ width: 40, height: 40, borderRadius: '50%', background: SELF_PROFILE.avatarColor, flexShrink: 0 }}
            >
              <PersonIcon width="18" height="18" style={{ color: 'white' }} />
            </Flex>
            <TextArea
              variant="soft"
              placeholder="What do you want to talk about?"
              aria-label="Post text"
              value={text}
              onChange={(e) => setText(e.target.value)}
              autoFocus
              style={{ flex: 1, border: 'none', boxShadow: 'none', outline: 'none', background: 'transparent', minHeight: 120, fontSize: 15, padding: 0 }}
            />
          </Flex>

          {image && (
            <Box style={{ position: 'relative' }}>
              <Box style={{ height: 180, borderRadius: 'var(--radius-4)', background: image }} />
              <IconButton
                size="1"
                variant="solid"
                color="gray"
                radius="full"
                onClick={() => setImage(null)}
                aria-label="Remove image"
                style={{ position: 'absolute', top: 8, right: 8, background: 'rgba(0,0,0,0.6)' }}
              >
                <Cross2Icon />
              </IconButton>
            </Box>
          )}

          <Flex align="center" gap="1" className="tap-target" onClick={() => setLocation(location ? null : 'IIT Bombay, Mumbai')}>
            <MapPin size={14} style={{ color: location ? 'var(--accent-9)' : 'var(--gray-9)' }} />
            <Text size="2" weight="medium" style={{ color: location ? 'var(--accent-9)' : 'var(--gray-11)' }}>
              {location || 'Add location'}
            </Text>
          </Flex>

          <Flex
            align="center"
            gap="1"
            className="tap-target"
            onClick={() => setAudienceOpen(true)}
            style={{ alignSelf: 'flex-start', border: '1px solid var(--gray-6)', borderRadius: 999, padding: '6px 12px' }}
          >
            <Text size="2" weight="medium">{audienceLabel}</Text>
            <ChevronDownIcon />
          </Flex>
        </Flex>

        {imagePickerOpen && (
          <Flex gap="2" px="4" pb="2" style={{ overflowX: 'auto' }}>
            {IMAGE_OPTIONS.map((bg, i) => (
              <Box
                key={i}
                className="tap-target"
                onClick={() => {
                  setImage(bg)
                  setImagePickerOpen(false)
                }}
                aria-label={`Use background image ${i + 1}`}
                style={{ width: 64, height: 64, borderRadius: 'var(--radius-3)', background: bg, flexShrink: 0, border: image === bg ? '2px solid var(--accent-9)' : 'none' }}
              />
            ))}
          </Flex>
        )}

        {toolToast && (
          <Flex px="4" pb="2">
            <Box style={{ background: 'var(--gray-12)', color: 'white', borderRadius: 'var(--radius-4)', padding: '8px 14px' }}>
              <Text size="1" style={{ color: 'white' }}>{toolToast}</Text>
            </Box>
          </Flex>
        )}

        <Flex align="center" gap="4" px="4" py="3" flexShrink="0" style={{ borderTop: '1px solid var(--gray-4)' }}>
          <Text
            size="3"
            weight="bold"
            className="tap-target"
            style={{ color: 'var(--gray-11)' }}
            onClick={() => showToolToast("Text formatting isn't available in this preview")}
          >
            Aa
          </Text>
          <Box className="tap-target" onClick={() => setImagePickerOpen((o) => !o)} aria-label="Add image">
            <Image size={20} style={{ color: imagePickerOpen ? 'var(--accent-9)' : 'var(--gray-10)' }} />
          </Box>
          <Box className="tap-target" onClick={() => setImagePickerOpen((o) => !o)} aria-label="Add photo">
            <Camera size={20} style={{ color: 'var(--gray-10)' }} />
          </Box>
          <Box className="tap-target" onClick={() => showToolToast("Adding links isn't available in this preview")} aria-label="Add link">
            <Link2 size={20} style={{ color: 'var(--gray-8)' }} />
          </Box>
          <Box className="tap-target" onClick={() => showToolToast("Attaching documents isn't available in this preview")} aria-label="Add document">
            <FileText size={20} style={{ color: 'var(--gray-8)' }} />
          </Box>
          <Box className="tap-target" onClick={() => showToolToast("AI writing assistance isn't available in this preview")} aria-label="AI assist">
            <Sparkles size={20} style={{ color: 'var(--gray-8)' }} />
          </Box>
        </Flex>
      </Flex>

      <AudienceSheet
        open={audienceOpen}
        onClose={() => setAudienceOpen(false)}
        everyone={everyone}
        setEveryone={setEveryone}
        communities={joinedCommunities}
        communityId={communityId}
        setCommunityId={setCommunityId}
      />
    </PhoneShell>
  )
}
