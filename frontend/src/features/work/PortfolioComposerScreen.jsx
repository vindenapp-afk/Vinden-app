import { useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Flex, Text, Box, IconButton, TextField, TextArea, Button, Heading, Select, Callout } from '@radix-ui/themes'
import { Cross2Icon, ExclamationTriangleIcon, ImageIcon } from '@radix-ui/react-icons'
import PhoneShell from '../../components/PhoneShell.jsx'
import Chip from '../../components/Chip.jsx'
import { useCreatePortfolio } from '../../services/content.hooks.js'
import { useMediaUpload } from '../../services/media.hooks.js'
import {
  WORK_TYPES,
  WORK_INTENT_TYPES,
  VISIBILITY_OPTIONS,
  PORTFOLIO_LINK_FIELDS,
  textToPortfolioBlocks,
} from '../../services/content.js'

const TITLE_MAX = 50
const SUMMARY_MAX = 100

export default function PortfolioComposerScreen() {
  const navigate = useNavigate()
  const create = useCreatePortfolio()
  const upload = useMediaUpload()
  const coverRef = useRef(null)

  const [title, setTitle] = useState('')
  const [shortDescription, setShortDescription] = useState('')
  const [workType, setWorkType] = useState('case_study')
  const [visibility, setVisibility] = useState('everyone')
  const [body, setBody] = useState('')
  const [skills, setSkills] = useState('')
  const [intents, setIntents] = useState([])
  const [links, setLinks] = useState({})
  const [cover, setCover] = useState(null) // { mediaId, previewUrl } | null
  const [error, setError] = useState(null)

  const canSubmit = title.trim().length > 0 && !create.isPending && !upload.isPending

  const toggleIntent = (key) =>
    setIntents((prev) => (prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]))

  const onCover = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setError(null)
    const previewUrl = URL.createObjectURL(file)
    setCover({ mediaId: null, previewUrl })
    try {
      const { mediaId } = await upload.mutateAsync({ file, kind: 'post_media' })
      setCover({ mediaId, previewUrl })
    } catch (err) {
      setCover(null)
      URL.revokeObjectURL(previewUrl)
      setError(err?.message || 'Could not upload the cover image.')
    }
  }

  const submit = (status) => {
    if (!canSubmit) {
      setError('Give your work a title.')
      return
    }
    setError(null)
    const skillList = skills.split(/[\n,]/).map((s) => s.trim().toLowerCase()).filter(Boolean).slice(0, 10)
    const linkBody = {}
    for (const f of PORTFOLIO_LINK_FIELDS) {
      const v = (links[f.key] || '').trim()
      if (v) linkBody[f.key] = v
    }
    const payload = {
      title: title.trim(),
      workType,
      visibility,
      status,
      blocks: textToPortfolioBlocks(body, cover?.mediaId),
      ...(shortDescription.trim() ? { shortDescription: shortDescription.trim() } : {}),
      ...(cover?.mediaId ? { coverMediaId: cover.mediaId } : {}),
      ...(skillList.length ? { skills: skillList } : {}),
      ...(intents.length ? { intents: intents.map((intentType) => ({ intentType })) } : {}),
      ...linkBody,
    }
    create.mutate(payload, {
      onSuccess: (res) => {
        const id = res?.id ?? res?.postId
        navigate(id ? `/work/${id}` : '/work')
      },
      onError: (err) => setError(err?.message || 'Could not publish the work.'),
    })
  }

  return (
    <PhoneShell>
      <Flex direction="column" style={{ flex: 1 }}>
        <Flex align="center" justify="between" px="4" py="3" flexShrink="0" style={{ borderBottom: '1px solid var(--gray-4)' }}>
          <IconButton variant="ghost" color="gray" onClick={() => navigate(-1)} aria-label="Close">
            <Cross2Icon width="20" height="20" />
          </IconButton>
          <Heading size="4">Add Work</Heading>
          <Flex gap="2">
            <Button size="2" variant="soft" disabled={!canSubmit} onClick={() => submit('draft')}>Draft</Button>
            <Button size="2" disabled={!canSubmit} onClick={() => submit('published')}>
              {create.isPending ? 'Publishing…' : 'Publish'}
            </Button>
          </Flex>
        </Flex>

        <Flex direction="column" px="4" pt="4" pb="6" gap="5" style={{ flex: 1, overflowY: 'auto' }}>
          {error && (
            <Callout.Root color="red" size="1">
              <Callout.Icon><ExclamationTriangleIcon /></Callout.Icon>
              <Callout.Text>{error}</Callout.Text>
            </Callout.Root>
          )}

          <Box>
            <Text size="2" weight="bold" style={{ display: 'block', marginBottom: 8 }}>
              Title <Text color="gray" weight="regular">({title.length}/{TITLE_MAX})</Text>
            </Text>
            <TextField.Root size="3" maxLength={TITLE_MAX} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Realtime chat infra rebuild" aria-label="Title" />
          </Box>

          <Box>
            <Text size="2" weight="bold" style={{ display: 'block', marginBottom: 8 }}>
              One-line summary <Text color="gray" weight="regular">({shortDescription.length}/{SUMMARY_MAX})</Text>
            </Text>
            <TextField.Root size="3" maxLength={SUMMARY_MAX} value={shortDescription} onChange={(e) => setShortDescription(e.target.value)} placeholder="What it is, in a sentence" aria-label="Summary" />
          </Box>

          <Flex gap="3">
            <Box style={{ flex: 1 }}>
              <Text size="2" weight="bold" style={{ display: 'block', marginBottom: 8 }}>Type</Text>
              <Select.Root value={workType} onValueChange={setWorkType}>
                <Select.Trigger aria-label="Work type" style={{ width: '100%' }} />
                <Select.Content>
                  {WORK_TYPES.map((t) => <Select.Item key={t.key} value={t.key}>{t.label}</Select.Item>)}
                </Select.Content>
              </Select.Root>
            </Box>
            <Box style={{ flex: 1 }}>
              <Text size="2" weight="bold" style={{ display: 'block', marginBottom: 8 }}>Visibility</Text>
              <Select.Root value={visibility} onValueChange={setVisibility}>
                <Select.Trigger aria-label="Visibility" style={{ width: '100%' }} />
                <Select.Content>
                  {VISIBILITY_OPTIONS.map((v) => <Select.Item key={v.key} value={v.key}>{v.label}</Select.Item>)}
                </Select.Content>
              </Select.Root>
            </Box>
          </Flex>

          <Box>
            <Text size="2" weight="bold" style={{ display: 'block', marginBottom: 8 }}>Cover image</Text>
            {cover ? (
              <Box style={{ position: 'relative' }}>
                <Box style={{ height: 150, borderRadius: 'var(--radius-4)', background: `center / cover no-repeat url(${JSON.stringify(cover.previewUrl)})`, opacity: cover.mediaId ? 1 : 0.6 }} />
                <IconButton size="1" variant="solid" color="gray" radius="full" onClick={() => { URL.revokeObjectURL(cover.previewUrl); setCover(null) }} aria-label="Remove cover" style={{ position: 'absolute', top: 8, right: 8, background: 'rgba(0,0,0,0.6)' }}>
                  <Cross2Icon />
                </IconButton>
              </Box>
            ) : (
              <Button size="2" variant="soft" color="gray" onClick={() => coverRef.current?.click()}>
                <ImageIcon /> {upload.isPending ? 'Uploading…' : 'Add cover'}
              </Button>
            )}
            <input ref={coverRef} type="file" accept="image/*" hidden onChange={onCover} aria-label="Cover image" />
          </Box>

          <Box>
            <Text size="2" weight="bold" style={{ display: 'block', marginBottom: 8 }}>
              Write-up <Text color="gray" weight="regular">(blank lines separate paragraphs; start a line with # for a heading)</Text>
            </Text>
            <TextArea variant="soft" value={body} onChange={(e) => setBody(e.target.value)} placeholder={'# The problem\nWhat you set out to solve…\n\n# What you built\nHow it works, the tradeoffs…'} style={{ minHeight: 160 }} aria-label="Write-up" />
          </Box>

          <Box>
            <Text size="2" weight="bold" style={{ display: 'block', marginBottom: 8 }}>
              Skills <Text color="gray" weight="regular">(comma separated, up to 10)</Text>
            </Text>
            <TextField.Root size="3" value={skills} onChange={(e) => setSkills(e.target.value)} placeholder="typescript, distributed systems, redis" aria-label="Skills" />
          </Box>

          <Box>
            <Text size="2" weight="bold" style={{ display: 'block', marginBottom: 8 }}>What are you looking for?</Text>
            <Flex gap="2" wrap="wrap">
              {WORK_INTENT_TYPES.map((i) => (
                <Chip key={i.key} label={i.label} selected={intents.includes(i.key)} onClick={() => toggleIntent(i.key)} />
              ))}
            </Flex>
          </Box>

          <Box>
            <Text size="2" weight="bold" style={{ display: 'block', marginBottom: 8 }}>Links <Text color="gray" weight="regular">(optional — used by verification)</Text></Text>
            <Flex direction="column" gap="2">
              {PORTFOLIO_LINK_FIELDS.map((f) => (
                <TextField.Root
                  key={f.key}
                  size="2"
                  value={links[f.key] || ''}
                  onChange={(e) => setLinks((p) => ({ ...p, [f.key]: e.target.value }))}
                  placeholder={f.placeholder}
                  aria-label={f.label}
                >
                  <TextField.Slot>{f.label}</TextField.Slot>
                </TextField.Root>
              ))}
            </Flex>
          </Box>
        </Flex>
      </Flex>
    </PhoneShell>
  )
}
