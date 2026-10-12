import { useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Flex, Text, Box, IconButton, TextField, TextArea, Button, Heading, Select, Callout } from '@radix-ui/themes'
import { Cross2Icon, ExclamationTriangleIcon, ImageIcon } from '@radix-ui/react-icons'
import PhoneShell from '../../components/PhoneShell.jsx'
import { useCreateBlog } from '../../services/content.hooks.js'
import { useMediaUpload } from '../../services/media.hooks.js'

const TITLE_MAX = 200
const DESC_MAX = 300

const VISIBILITY = [
  { key: 'everyone', label: 'Everyone' },
  { key: 'connections', label: 'Connections only' },
]

export default function BlogComposerScreen() {
  const navigate = useNavigate()
  const create = useCreateBlog()
  const upload = useMediaUpload()
  const coverRef = useRef(null)

  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [contentMd, setContentMd] = useState('')
  const [tags, setTags] = useState('')
  const [visibility, setVisibility] = useState('everyone')
  const [cover, setCover] = useState(null)
  const [error, setError] = useState(null)

  const canSubmit = title.trim().length > 0 && contentMd.trim().length > 0 && !create.isPending && !upload.isPending

  const onCover = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setError(null)
    const previewUrl = URL.createObjectURL(file)
    setCover({ mediaId: null, previewUrl })
    try {
      const { mediaId } = await upload.mutateAsync({ file, kind: 'cover_image' })
      setCover({ mediaId, previewUrl })
    } catch (err) {
      setCover(null)
      URL.revokeObjectURL(previewUrl)
      setError(err?.message || 'Could not upload the cover image.')
    }
  }

  const submit = (status) => {
    if (!canSubmit) {
      setError(title.trim() ? 'Write something in the body first.' : 'Give your blog a title.')
      return
    }
    setError(null)
    const tagList = tags.split(/[\n,]/).map((t) => t.trim()).filter(Boolean).slice(0, 10)
    create.mutate(
      {
        title: title.trim(),
        contentMd: contentMd.trim(),
        visibility,
        status,
        ...(description.trim() ? { description: description.trim() } : {}),
        ...(cover?.mediaId ? { coverMediaId: cover.mediaId } : {}),
        ...(tagList.length ? { tags: tagList } : {}),
      },
      {
        onSuccess: () => navigate('/profile'),
        onError: (err) => setError(err?.message || 'Could not publish the blog.'),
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
          <Heading as="h1" size="4">Write a Blog</Heading>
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
            <TextField.Root size="3" maxLength={TITLE_MAX} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="A clear, specific headline" aria-label="Title" />
          </Box>

          <Box>
            <Text size="2" weight="bold" style={{ display: 'block', marginBottom: 8 }}>
              Standfirst <Text color="gray" weight="regular">({description.length}/{DESC_MAX})</Text>
            </Text>
            <TextArea variant="soft" maxLength={DESC_MAX} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="The one-paragraph hook shown in previews" style={{ minHeight: 64 }} aria-label="Standfirst" />
          </Box>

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
              Body <Text color="gray" weight="regular">(Markdown)</Text>
            </Text>
            <TextArea variant="soft" value={contentMd} onChange={(e) => setContentMd(e.target.value)} placeholder={'## Section\n\nWrite in **Markdown**. Lists, `code`, [links](https://…) all work.'} style={{ minHeight: 240, fontFamily: 'var(--code-font-family, monospace)' }} aria-label="Body" />
          </Box>

          <Flex gap="3">
            <Box style={{ flex: 1 }}>
              <Text size="2" weight="bold" style={{ display: 'block', marginBottom: 8 }}>Tags <Text color="gray" weight="regular">(comma separated)</Text></Text>
              <TextField.Root size="3" value={tags} onChange={(e) => setTags(e.target.value)} placeholder="engineering, postgres" aria-label="Tags" />
            </Box>
            <Box style={{ width: 150 }}>
              <Text size="2" weight="bold" style={{ display: 'block', marginBottom: 8 }}>Visibility</Text>
              <Select.Root value={visibility} onValueChange={setVisibility}>
                <Select.Trigger aria-label="Visibility" style={{ width: '100%' }} />
                <Select.Content>
                  {VISIBILITY.map((v) => <Select.Item key={v.key} value={v.key}>{v.label}</Select.Item>)}
                </Select.Content>
              </Select.Root>
            </Box>
          </Flex>
        </Flex>
      </Flex>
    </PhoneShell>
  )
}
