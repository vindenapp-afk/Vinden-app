import { useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Flex, Text, Box, IconButton, TextField, TextArea, Button, Heading, Select, Callout, DropdownMenu, AlertDialog } from '@radix-ui/themes'
import { Cross2Icon, ExclamationTriangleIcon, ImageIcon, PlusIcon, ChevronUpIcon, ChevronDownIcon, TrashIcon, GitHubLogoIcon } from '@radix-ui/react-icons'
import PhoneShell from '../../components/PhoneShell.jsx'
import Chip from '../../components/Chip.jsx'
import { useCreatePortfolio } from '../../services/content.hooks.js'
import { useMediaUpload } from '../../services/media.hooks.js'
import { useGithubRepos, useGithubStatus } from '../../services/github.hooks.js'
import { githubErrorMessage } from '../../services/github.js'
import { goBack } from '../../utils/goBack.js'
import {
  WORK_TYPES,
  WORK_INTENT_TYPES,
  VISIBILITY_OPTIONS,
  PORTFOLIO_LINK_FIELDS,
} from '../../services/content.js'

const TITLE_MAX = 50
const SUMMARY_MAX = 100

// The block types the editor exposes (a subset of the schema's full set).
const BLOCK_TYPES = [
  { key: 'heading', label: 'Heading' },
  { key: 'paragraph', label: 'Paragraph' },
  { key: 'list', label: 'List' },
  { key: 'code', label: 'Code' },
  { key: 'link', label: 'Link' },
  { key: 'image', label: 'Image' },
  { key: 'divider', label: 'Divider' },
]

let _bid = 0
const newBlock = (blockType) => ({ id: `b${++_bid}`, blockType, contentText: '', mediaId: null, previewUrl: null })

function BlockEditor({ blocks, setBlocks, uploadFn }) {
  const patch = (id, next) => setBlocks((bs) => bs.map((b) => (b.id === id ? { ...b, ...next } : b)))
  const remove = (id) => setBlocks((bs) => bs.filter((b) => b.id !== id))
  const move = (id, dir) =>
    setBlocks((bs) => {
      const i = bs.findIndex((b) => b.id === id)
      const j = i + dir
      if (i < 0 || j < 0 || j >= bs.length) return bs
      const copy = [...bs]
      ;[copy[i], copy[j]] = [copy[j], copy[i]]
      return copy
    })

  const onImage = (id) => async (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    const previewUrl = URL.createObjectURL(file)
    patch(id, { previewUrl, mediaId: null })
    try {
      const { mediaId } = await uploadFn(file)
      patch(id, { mediaId })
    } catch {
      patch(id, { previewUrl: null })
    }
  }

  return (
    <Flex direction="column" gap="3">
      {blocks.map((b, i) => (
        <Box key={b.id} style={{ border: '1px solid var(--gray-5)', borderRadius: 'var(--radius-3)', padding: 10 }}>
          <Flex align="center" justify="between" mb="2">
            <Text size="1" weight="bold" color="gray" style={{ letterSpacing: 0.3 }}>
              {BLOCK_TYPES.find((t) => t.key === b.blockType)?.label.toUpperCase() ?? b.blockType}
            </Text>
            <Flex gap="1">
              <IconButton size="1" variant="ghost" color="gray" disabled={i === 0} onClick={() => move(b.id, -1)} aria-label="Move up"><ChevronUpIcon /></IconButton>
              <IconButton size="1" variant="ghost" color="gray" disabled={i === blocks.length - 1} onClick={() => move(b.id, 1)} aria-label="Move down"><ChevronDownIcon /></IconButton>
              <IconButton size="1" variant="ghost" color="red" onClick={() => remove(b.id)} aria-label="Delete block"><TrashIcon /></IconButton>
            </Flex>
          </Flex>

          {b.blockType === 'divider' && <Box style={{ height: 1, background: 'var(--gray-6)', margin: '6px 0' }} />}

          {b.blockType === 'heading' && (
            <TextField.Root size="3" value={b.contentText} onChange={(e) => patch(b.id, { contentText: e.target.value })} placeholder="Section heading" aria-label="Heading text" />
          )}

          {(b.blockType === 'paragraph' || b.blockType === 'code') && (
            <TextArea
              variant="soft"
              value={b.contentText}
              onChange={(e) => patch(b.id, { contentText: e.target.value })}
              placeholder={b.blockType === 'code' ? 'Paste a code snippet' : 'Write a paragraph'}
              style={{ minHeight: 90, ...(b.blockType === 'code' ? { fontFamily: 'var(--code-font-family, monospace)' } : {}) }}
              aria-label={`${b.blockType} text`}
            />
          )}

          {b.blockType === 'list' && (
            <TextArea variant="soft" value={b.contentText} onChange={(e) => patch(b.id, { contentText: e.target.value })} placeholder={'One item per line'} style={{ minHeight: 90 }} aria-label="List items" />
          )}

          {b.blockType === 'link' && (
            <TextField.Root size="3" value={b.contentText} onChange={(e) => patch(b.id, { contentText: e.target.value })} placeholder="https://…" aria-label="Link URL" />
          )}

          {b.blockType === 'image' && (
            b.previewUrl ? (
              <Box style={{ height: 140, borderRadius: 'var(--radius-3)', background: `center / cover no-repeat url(${JSON.stringify(b.previewUrl)})`, opacity: b.mediaId ? 1 : 0.6 }} />
            ) : (
              <label>
                <Button size="1" variant="soft" color="gray" asChild><span><ImageIcon /> Choose image</span></Button>
                <input type="file" accept="image/*" hidden onChange={onImage(b.id)} aria-label="Block image" />
              </label>
            )
          )}
        </Box>
      ))}

      <DropdownMenu.Root>
        <DropdownMenu.Trigger>
          <Button size="2" variant="soft"><PlusIcon /> Add block</Button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Content>
          {BLOCK_TYPES.map((t) => (
            <DropdownMenu.Item key={t.key} onClick={() => setBlocks((bs) => [...bs, newBlock(t.key)])}>{t.label}</DropdownMenu.Item>
          ))}
        </DropdownMenu.Content>
      </DropdownMenu.Root>
    </Flex>
  )
}

const NO_REPO = 'none'

/**
 * GitHub project for a one-time submission: the user picks a repository they
 * granted to the Vinden GitHub App; the server locks its latest commit at publish.
 */
function GithubProjectPicker({ repoId, setRepoId }) {
  const navigate = useNavigate()
  const status = useGithubStatus()
  const s = status.data
  const repos = useGithubRepos(!!s?.connected)

  if (status.isPending) return <Text size="2" color="gray" role="status">Checking GitHub…</Text>
  if (status.isError) return <Text size="2" color="red" role="alert">Could not check your GitHub connection.</Text>
  if (!s.configured) return <Text size="2" color="gray">GitHub projects are not available yet.</Text>
  if (!s.connected)
    return (
      <Flex direction="column" gap="2" align="start">
        <Text size="2" color="gray">
          {s.status === 'revoked' ? 'Your GitHub access expired. Reconnect to submit a project.' : 'Connect GitHub to submit a project for verification.'}
        </Text>
        <Button size="2" variant="soft" onClick={() => navigate('/settings/github')}>
          <GitHubLogoIcon /> {s.status === 'revoked' ? 'Reconnect GitHub' : 'Connect GitHub'}
        </Button>
      </Flex>
    )

  const { used, limit } = s.projects
  const full = used >= limit
  if (repos.isPending) return <Text size="2" color="gray" role="status">Loading repositories…</Text>
  if (repos.isError) return <Text size="2" color="red" role="alert">{githubErrorMessage(repos.error)}</Text>
  const items = repos.data.items
  const chosen = items.find((r) => r.id === repoId)
  return (
    <Flex direction="column" gap="2">
      <Select.Root value={repoId || NO_REPO} onValueChange={(v) => setRepoId(v === NO_REPO ? '' : v)} disabled={full && !repoId}>
        <Select.Trigger aria-label="GitHub repository" style={{ width: '100%' }} />
        <Select.Content>
          <Select.Item value={NO_REPO}>No GitHub project</Select.Item>
          {items.map((r) => (
            <Select.Item key={r.id} value={r.id}>{r.fullName}{r.private ? ' (private)' : ''}</Select.Item>
          ))}
        </Select.Content>
      </Select.Root>
      <Text size="1" color={full ? 'red' : 'gray'}>
        {full
          ? `You have used all ${limit} free project submissions.`
          : `${used} of ${limit} free project submissions used.`}
        {items.length === 0 && ' No repositories shared with Vinden yet: choose them in Settings > GitHub.'}
      </Text>
      {chosen && (
        <Text size="1" color="gray">
          When you publish, the latest commit on {chosen.defaultBranch} is locked and verified once. It cannot be changed later; a newer commit needs a new work.
          {' '}Drafts are not available for GitHub projects, because publishing is what locks the commit.
        </Text>
      )}
    </Flex>
  )
}

/** Editor block state → the `blocks` array the API expects. */
function toApiBlocks(blocks) {
  return blocks
    .map((b, i) => {
      const base = { ordinal: i, blockType: b.blockType }
      if (b.blockType === 'divider') return base
      if (b.blockType === 'image') return b.mediaId ? { ...base, mediaId: b.mediaId } : null
      const text = (b.contentText || '').trim()
      if (!text) return null
      return { ...base, contentText: text }
    })
    .filter(Boolean)
    .map((b, i) => ({ ...b, ordinal: i }))
}

export default function PortfolioComposerScreen() {
  const navigate = useNavigate()
  const create = useCreatePortfolio()
  const upload = useMediaUpload()
  const coverRef = useRef(null)

  const [title, setTitle] = useState('')
  const [shortDescription, setShortDescription] = useState('')
  const [workType, setWorkType] = useState('case_study')
  const [visibility, setVisibility] = useState('everyone')
  const [blocks, setBlocks] = useState(() => [newBlock('paragraph')])
  const [skills, setSkills] = useState('')
  const [intents, setIntents] = useState([])
  const [links, setLinks] = useState({})
  const [cover, setCover] = useState(null)
  const [repoId, setRepoId] = useState('')
  const [error, setError] = useState(null)
  const [confirmGithub, setConfirmGithub] = useState(false)
  const githubStatus = useGithubStatus()
  const githubRepos = useGithubRepos(!!githubStatus.data?.connected)
  const chosenRepo = githubRepos.data?.items?.find((r) => r.id === repoId)
  const quota = githubStatus.data?.projects

  const uploadImage = async (file) => upload.mutateAsync({ file, kind: 'post_media' })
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
      const { mediaId } = await uploadImage(file)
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
      blocks: toApiBlocks(blocks),
      ...(shortDescription.trim() ? { shortDescription: shortDescription.trim() } : {}),
      ...(cover?.mediaId ? { coverMediaId: cover.mediaId } : {}),
      ...(skillList.length ? { skills: skillList } : {}),
      ...(intents.length ? { intents: intents.map((intentType) => ({ intentType })) } : {}),
      ...(repoId ? { githubRepoId: repoId } : {}),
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
          <IconButton variant="ghost" color="gray" onClick={() => goBack(navigate)} aria-label="Close">
            <Cross2Icon width="20" height="20" />
          </IconButton>
          <Heading as="h1" size="4">Add Work</Heading>
          <Flex gap="2">
            <Button
              size="2"
              variant="soft"
              disabled={!canSubmit || !!repoId}
              title={repoId ? 'A GitHub project is locked when you publish' : undefined}
              onClick={() => submit('draft')}
            >
              Draft
            </Button>
            <Button size="2" disabled={!canSubmit} onClick={() => (repoId && canSubmit ? setConfirmGithub(true) : submit('published'))}>
              {create.isPending ? 'Publishing…' : 'Publish'}
            </Button>
          </Flex>
        </Flex>

        <AlertDialog.Root open={confirmGithub} onOpenChange={setConfirmGithub}>
          <AlertDialog.Content maxWidth="420px">
            <AlertDialog.Title>Submit this GitHub project?</AlertDialog.Title>
            <AlertDialog.Description size="2">
              {chosenRepo ? <><b>{chosenRepo.fullName}</b> will be locked at the latest commit on {chosenRepo.defaultBranch} and verified once.</> : 'The repository will be locked at its latest commit and verified once.'}
              {' '}The result is final for that commit.
              {quota && <> This uses 1 of your {quota.limit} free project submissions ({Math.max(0, quota.limit - quota.used - 1)} left after this). Deleting the work later does not give it back.</>}
            </AlertDialog.Description>
            <Flex gap="3" mt="4" justify="end">
              <AlertDialog.Cancel>
                <Button variant="soft" color="gray">Cancel</Button>
              </AlertDialog.Cancel>
              <AlertDialog.Action>
                <Button onClick={() => submit('published')}>Submit and publish</Button>
              </AlertDialog.Action>
            </Flex>
          </AlertDialog.Content>
        </AlertDialog.Root>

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
                <IconButton size="1" variant="solid" color="gray" onClick={() => { URL.revokeObjectURL(cover.previewUrl); setCover(null) }} aria-label="Remove cover" style={{ position: 'absolute', top: 8, right: 8, background: 'rgba(0,0,0,0.6)' }}>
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
            <Text size="2" weight="bold" style={{ display: 'block', marginBottom: 8 }}>Write-up</Text>
            <BlockEditor blocks={blocks} setBlocks={setBlocks} uploadFn={uploadImage} />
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
            <Text size="2" weight="bold" style={{ display: 'block', marginBottom: 8 }}>GitHub project</Text>
            <GithubProjectPicker repoId={repoId} setRepoId={setRepoId} />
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
