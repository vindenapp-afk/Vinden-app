import { useState } from 'react'
import { KeyboardAvoidingView, Platform, ScrollView } from 'react-native'
import { router } from 'expo-router'
import { Box, Text, IconButton, TextField, TextArea, Button, Tag, Select } from '@hatch/ui'
import { useCreatePortfolio } from '../../services/content.hooks'
import { WORK_TYPES, WORK_INTENT_TYPES, VISIBILITY_OPTIONS, PORTFOLIO_LINK_FIELDS } from '../../services/content'

const TITLE_MAX = 50
const SUMMARY_MAX = 100

// The block types the editor exposes — a text-only subset of the schema's
// full set. 'image' is dropped pending M8's media pipeline.
const BLOCK_TYPES = [
  { key: 'heading', label: 'Heading' },
  { key: 'paragraph', label: 'Paragraph' },
  { key: 'list', label: 'List' },
  { key: 'code', label: 'Code' },
  { key: 'link', label: 'Link' },
  { key: 'divider', label: 'Divider' },
] as const

type BlockType = (typeof BLOCK_TYPES)[number]['key']
type Block = { id: string; blockType: BlockType; contentText: string }

let _bid = 0
const newBlock = (blockType: BlockType): Block => ({ id: `b${++_bid}`, blockType, contentText: '' })

function BlockEditor({ blocks, setBlocks }: { blocks: Block[]; setBlocks: (fn: (bs: Block[]) => Block[]) => void }) {
  const patch = (id: string, text: string) => setBlocks((bs) => bs.map((b) => (b.id === id ? { ...b, contentText: text } : b)))
  const remove = (id: string) => setBlocks((bs) => bs.filter((b) => b.id !== id))
  const move = (id: string, dir: 1 | -1) =>
    setBlocks((bs) => {
      const i = bs.findIndex((b) => b.id === id)
      const j = i + dir
      if (i < 0 || j < 0 || j >= bs.length) return bs
      const copy = [...bs]
      ;[copy[i], copy[j]] = [copy[j], copy[i]]
      return copy
    })

  return (
    <Box gap={3}>
      {blocks.map((b, i) => (
        <Box key={b.id} borderWidth={1} borderRadius={3} padding={3} gap={2} style={{ borderColor: 'rgba(0,0,0,0.1)' }}>
          <Box flexDirection="row" alignItems="center" justifyContent="space-between">
            <Text variant="caption" color="textMuted" style={{ letterSpacing: 0.3 }}>
              {BLOCK_TYPES.find((t) => t.key === b.blockType)?.label.toUpperCase() ?? b.blockType}
            </Text>
            <Box flexDirection="row" gap={1}>
              <IconButton name="chevronUp" size={1} accessibilityLabel="Move up" variant="ghost" color="neutral" disabled={i === 0} onPress={() => move(b.id, -1)} />
              <IconButton name="chevronDown" size={1} accessibilityLabel="Move down" variant="ghost" color="neutral" disabled={i === blocks.length - 1} onPress={() => move(b.id, 1)} />
              <IconButton name="trash" size={1} accessibilityLabel="Delete block" variant="ghost" color="error" onPress={() => remove(b.id)} />
            </Box>
          </Box>

          {b.blockType === 'divider' && <Box height={1} style={{ backgroundColor: 'rgba(0,0,0,0.12)' }} />}

          {b.blockType === 'heading' && (
            <TextField size={3} value={b.contentText} onChangeText={(t) => patch(b.id, t)} placeholder="Section heading" accessibilityLabel="Heading text" />
          )}

          {(b.blockType === 'paragraph' || b.blockType === 'code') && (
            <TextArea
              variant="soft"
              size={3}
              value={b.contentText}
              onChangeText={(t) => patch(b.id, t)}
              placeholder={b.blockType === 'code' ? 'Paste a code snippet' : 'Write a paragraph'}
              accessibilityLabel={`${b.blockType} text`}
            />
          )}

          {b.blockType === 'list' && (
            <TextArea variant="soft" size={3} value={b.contentText} onChangeText={(t) => patch(b.id, t)} placeholder="One item per line" accessibilityLabel="List items" />
          )}

          {b.blockType === 'link' && (
            <TextField size={3} value={b.contentText} onChangeText={(t) => patch(b.id, t)} placeholder="https://…" autoCapitalize="none" keyboardType="url" accessibilityLabel="Link URL" />
          )}
        </Box>
      ))}

      <Box gap={2}>
        <Text variant="caption" color="textMuted">Add block</Text>
        <Box flexDirection="row" flexWrap="wrap" gap={2}>
          {BLOCK_TYPES.map((t) => (
            <Tag key={t.key} onPress={() => setBlocks((bs) => [...bs, newBlock(t.key)])}>{t.label}</Tag>
          ))}
        </Box>
      </Box>
    </Box>
  )
}

/** Editor block state → the `blocks` array the API expects. */
function toApiBlocks(blocks: Block[]) {
  return blocks
    .map((b, i) => {
      const base = { ordinal: i, blockType: b.blockType }
      if (b.blockType === 'divider') return base
      const text = b.contentText.trim()
      if (!text) return null
      return { ...base, contentText: text }
    })
    .filter((b): b is NonNullable<typeof b> => !!b)
    .map((b, i) => ({ ...b, ordinal: i }))
}

// Port of frontend/src/features/work/PortfolioComposerScreen.jsx — drops the
// cover image and per-block image type (M8's media pipeline), matching
// PostComposerScreen's text-only scope on mobile.
export default function PortfolioComposerScreen() {
  const create = useCreatePortfolio()

  const [title, setTitle] = useState('')
  const [shortDescription, setShortDescription] = useState('')
  const [workType, setWorkType] = useState('case_study')
  const [visibility, setVisibility] = useState('everyone')
  const [blocks, setBlocks] = useState<Block[]>(() => [newBlock('paragraph')])
  const [skills, setSkills] = useState('')
  const [intents, setIntents] = useState<string[]>([])
  const [links, setLinks] = useState<Record<string, string>>({})
  const [error, setError] = useState('')

  const canSubmit = title.trim().length > 0 && !create.isPending

  const toggleIntent = (key: string) =>
    setIntents((prev) => (prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]))

  const submit = (status: 'draft' | 'published') => {
    if (!canSubmit) {
      setError('Give your work a title.')
      return
    }
    setError('')
    const skillList = skills.split(/[\n,]/).map((s) => s.trim().toLowerCase()).filter(Boolean).slice(0, 10)
    const linkBody: Record<string, string> = {}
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
      ...(skillList.length ? { skills: skillList } : {}),
      ...(intents.length ? { intents: intents.map((intentType) => ({ intentType })) } : {}),
      ...linkBody,
    }
    create.mutate(payload, {
      onSuccess: (res: any) => {
        const id = res?.id ?? res?.postId
        router.replace(id ? (`/work/${id}` as any) : ('/(tabs)/work' as any))
      },
      onError: (err: any) => setError(err?.message || 'Could not publish the work.'),
    })
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Box flex={1} backgroundColor="bg">
        <Box flexDirection="row" alignItems="center" justifyContent="space-between" paddingHorizontal={4} paddingVertical={3} borderBottomWidth={1} style={{ borderColor: 'rgba(0,0,0,0.08)' }}>
          <IconButton name="close" accessibilityLabel="Close" variant="ghost" color="neutral" onPress={() => router.back()} />
          <Text variant="title">Add Work</Text>
          <Box flexDirection="row" gap={2}>
            <Button size={2} variant="soft" color="neutral" disabled={!canSubmit} onPress={() => submit('draft')}>Draft</Button>
            <Button size={2} disabled={!canSubmit} onPress={() => submit('published')}>
              {create.isPending ? 'Publishing…' : 'Publish'}
            </Button>
          </Box>
        </Box>

        <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 16, paddingBottom: 48, gap: 20 }}>
          {error ? <Text variant="caption" color="dangerText">{error}</Text> : null}

          <Box gap={2}>
            <Text variant="label">Title ({title.length}/{TITLE_MAX})</Text>
            <TextField size={3} maxLength={TITLE_MAX} value={title} onChangeText={setTitle} placeholder="e.g. Realtime chat infra rebuild" accessibilityLabel="Title" />
          </Box>

          <Box gap={2}>
            <Text variant="label">One-line summary ({shortDescription.length}/{SUMMARY_MAX})</Text>
            <TextField size={3} maxLength={SUMMARY_MAX} value={shortDescription} onChangeText={setShortDescription} placeholder="What it is, in a sentence" accessibilityLabel="Summary" />
          </Box>

          <Box flexDirection="row" gap={3}>
            <Box flex={1} gap={2}>
              <Text variant="label">Type</Text>
              <Select
                value={workType}
                onValueChange={setWorkType}
                options={WORK_TYPES.map((t) => ({ value: t.key, label: t.label }))}
              />
            </Box>
            <Box flex={1} gap={2}>
              <Text variant="label">Visibility</Text>
              <Select
                value={visibility}
                onValueChange={setVisibility}
                options={VISIBILITY_OPTIONS.map((v) => ({ value: v.key, label: v.label }))}
              />
            </Box>
          </Box>

          <Box gap={2}>
            <Text variant="label">Write-up</Text>
            <BlockEditor blocks={blocks} setBlocks={setBlocks} />
          </Box>

          <Box gap={2}>
            <Text variant="label">Skills (comma separated, up to 10)</Text>
            <TextField size={3} value={skills} onChangeText={setSkills} placeholder="typescript, distributed systems, redis" accessibilityLabel="Skills" />
          </Box>

          <Box gap={2}>
            <Text variant="label">What are you looking for?</Text>
            <Box flexDirection="row" flexWrap="wrap" gap={2}>
              {WORK_INTENT_TYPES.map((i) => (
                <Tag key={i.key} selected={intents.includes(i.key)} onPress={() => toggleIntent(i.key)}>{i.label}</Tag>
              ))}
            </Box>
          </Box>

          <Box gap={2}>
            <Text variant="label">Links (optional — used by verification)</Text>
            <Box gap={2}>
              {PORTFOLIO_LINK_FIELDS.map((f) => (
                <TextField
                  key={f.key}
                  size={2}
                  value={links[f.key] || ''}
                  onChangeText={(t) => setLinks((p) => ({ ...p, [f.key]: t }))}
                  placeholder={f.placeholder}
                  autoCapitalize="none"
                  keyboardType="url"
                  accessibilityLabel={f.label}
                />
              ))}
            </Box>
          </Box>
        </ScrollView>
      </Box>
    </KeyboardAvoidingView>
  )
}
