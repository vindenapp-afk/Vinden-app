import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Flex, Text, Box, IconButton, Button, TextField, TextArea, Heading, Callout } from '@radix-ui/themes'
import { Cross2Icon, CheckIcon, ExclamationTriangleIcon } from '@radix-ui/react-icons'
import PhoneShell from '../../components/PhoneShell.jsx'
import Chip from '../../components/Chip.jsx'
import {
  COMMUNITY_CATEGORIES,
  VISIBILITY_OPTIONS,
  POSTING_ACCESS_OPTIONS,
} from '../../services/communities.js'
import { useCreateCommunity } from '../../services/communities.hooks.js'
import { goBack } from '../../utils/goBack.js'

export default function NewCommunityScreen() {
  const navigate = useNavigate()
  const create = useCreateCommunity()
  const [name, setName] = useState('')
  const [categories, setCategories] = useState([])
  const [description, setDescription] = useState('')
  const [visibility, setVisibility] = useState('public')
  const [whoCanPost, setWhoCanPost] = useState('everyone')
  const [guidelines, setGuidelines] = useState('')
  const [error, setError] = useState(null)

  const toggleCategory = (cat) => {
    setCategories((prev) =>
      prev.includes(cat) ? prev.filter((c) => c !== cat) : prev.length < 2 ? [...prev, cat] : prev,
    )
  }

  const canCreate = name.trim().length > 0 && !create.isPending

  const handleCreate = () => {
    if (!canCreate) return
    setError(null)
    const guidelineLines = guidelines
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean)
      .slice(0, 10)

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
      onSuccess: (res) => {
        if (res?.communityId) navigate(`/community/${res.communityId}`)
        else navigate('/community')
      },
      onError: (err) => setError(err?.message || 'Could not create the community.'),
    })
  }

  return (
    <PhoneShell>
      <Flex direction="column" style={{ flex: 1 }}>
        <Flex align="center" justify="between" px="4" py="3" flexShrink="0" style={{ borderBottom: '1px solid var(--gray-4)' }}>
          <IconButton variant="ghost" color="gray" onClick={() => goBack(navigate)} aria-label="Close">
            <Cross2Icon width="20" height="20" />
          </IconButton>
          <Heading as="h1" size="4">New Community</Heading>
          <Button size="2" disabled={!canCreate} onClick={handleCreate}>
            {create.isPending ? 'Creating…' : 'Create'}
          </Button>
        </Flex>

        <Flex direction="column" px="4" pt="4" pb="6" gap="5" style={{ flex: 1, overflowY: 'auto' }}>
          {error && (
            <Callout.Root color="red" size="1">
              <Callout.Icon><ExclamationTriangleIcon /></Callout.Icon>
              <Callout.Text>{error}</Callout.Text>
            </Callout.Root>
          )}

          <Box>
            <Text size="2" weight="bold" style={{ display: 'block', marginBottom: 8 }}>Name</Text>
            <TextField.Root size="3" placeholder="e.g. Product Managers Guild" value={name} onChange={(e) => setName(e.target.value)} aria-label="Community name" />
          </Box>

          <Box>
            <Text size="2" weight="bold" style={{ display: 'block', marginBottom: 8 }}>
              Category <Text color="gray" weight="regular">(pick up to 2)</Text>
            </Text>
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
                  key={opt.key}
                  align="center"
                  justify="between"
                  className="tap-target"
                  onClick={() => setVisibility(opt.key)}
                  style={{
                    border: visibility === opt.key ? '1px solid var(--accent-9)' : '1px solid var(--gray-6)',
                    borderRadius: 'var(--radius-3)',
                    padding: '10px 14px',
                  }}
                >
                  <Box>
                    <Text size="2" weight="medium" style={{ display: 'block' }}>{opt.label}</Text>
                    <Text size="1" color="gray">{opt.hint}</Text>
                  </Box>
                  {visibility === opt.key && <CheckIcon style={{ color: 'var(--accent-9)' }} />}
                </Flex>
              ))}
            </Flex>
          </Box>

          <Box>
            <Text size="2" weight="bold" style={{ display: 'block', marginBottom: 8 }}>Posting Access</Text>
            <Flex direction="column" gap="2">
              {POSTING_ACCESS_OPTIONS.map((opt) => (
                <Flex
                  key={opt.key}
                  align="center"
                  justify="between"
                  className="tap-target"
                  onClick={() => setWhoCanPost(opt.key)}
                  style={{
                    border: whoCanPost === opt.key ? '1px solid var(--accent-9)' : '1px solid var(--gray-6)',
                    borderRadius: 'var(--radius-3)',
                    padding: '10px 14px',
                  }}
                >
                  <Box>
                    <Text size="2" weight="medium" style={{ display: 'block' }}>{opt.label}</Text>
                    <Text size="1" color="gray">{opt.hint}</Text>
                  </Box>
                  {whoCanPost === opt.key && <CheckIcon style={{ color: 'var(--accent-9)' }} />}
                </Flex>
              ))}
            </Flex>
          </Box>

          <Box>
            <Text size="2" weight="bold" style={{ display: 'block', marginBottom: 8 }}>
              Guidelines <Text color="gray" weight="regular">(optional, one per line)</Text>
            </Text>
            <TextArea
              variant="soft"
              placeholder={'Be respectful\nStay on topic\nNo spam or self-promotion'}
              value={guidelines}
              onChange={(e) => setGuidelines(e.target.value)}
              style={{ minHeight: 70 }}
            />
          </Box>
        </Flex>
      </Flex>
    </PhoneShell>
  )
}
