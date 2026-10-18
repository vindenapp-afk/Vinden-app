import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Box, Button, Flex, Heading, Select, Text, TextArea, TextField } from '@radix-ui/themes'
import PhoneShell from '../../components/PhoneShell.jsx'
import SettingsHeader from '../../components/SettingsHeader.jsx'
import { useCreatePost } from '../../services/content.hooks.js'
import { useMediaUpload } from '../../services/media.hooks.js'

export default function PublicationComposerScreen({ kind }) {
  const navigate = useNavigate()
  const create = useCreatePost()
  const upload = useMediaUpload()
  const lock = useRef(false)
  const [title, setTitle] = useState('')
  const [subtitle, setSubtitle] = useState('')
  const [description, setDescription] = useState('')
  const [url, setUrl] = useState('')
  const [visibility, setVisibility] = useState('everyone')
  const [cover, setCover] = useState(null)
  const [error, setError] = useState('')
  const [review, setReview] = useState(false)
  const podcast = kind === 'podcast'
  const busy = create.isPending || upload.isPending
  let validUrl = false
  try { const parsed = new URL(url); validUrl = parsed.protocol === 'https:' && !parsed.username && !parsed.password } catch { /* validated below */ }
  const valid = !!title.trim() && validUrl && !busy
  useEffect(() => () => { if (cover?.preview) URL.revokeObjectURL(cover.preview) }, [cover?.preview])
  async function addCover(event) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setError('')
    try {
      const result = await upload.mutateAsync({ file, kind: 'post_media' })
      setCover({ id: result.mediaId, preview: URL.createObjectURL(file) })
    } catch (err) { setError(err.message || 'Could not upload the cover image.') }
  }
  async function publish() {
    if (!valid || lock.current) return
    lock.current = true
    setError('')
    try {
      const result = await create.mutateAsync({ postType: kind, contentText: description.trim(), visibility, status: 'published', publication: { kind, title: title.trim(), subtitle: subtitle.trim(), url: url.trim() }, ...(cover ? { mediaIds: [cover.id] } : {}) })
      navigate(`/posts/${result.id}`)
    } catch (err) { setError(err.message || 'Could not publish. Your details are kept so you can retry.') }
    finally { lock.current = false }
  }
  return <PhoneShell><SettingsHeader title={podcast ? 'Add Podcast' : 'Launch Product'} />
    <Flex direction="column" gap="5" px="4" py="5">
      <Text size="2" color="gray">{podcast ? 'Share an episode from your podcast host.' : 'Share what you’ve built and invite people to try it.'}</Text>
      {review ? <Box><Text size="1" color="gray">{podcast ? 'PODCAST' : 'PRODUCT'}</Text><Heading as="h2" size="5" mt="2">{title}</Heading><Text as="p">{subtitle}</Text><Text as="p" style={{ whiteSpace: 'pre-wrap' }}>{description}</Text><Text size="2" style={{ overflowWrap: 'anywhere' }}>{url}</Text><Text as="p" size="2" color="gray">Audience: {visibility === 'everyone' ? 'Everyone' : 'Connections only'}</Text></Box>
        : <>
          <label><Text as="div" size="2" mb="2">{podcast ? 'Episode title' : 'Product name'}</Text><TextField.Root aria-label={podcast ? 'Episode title' : 'Product name'} maxLength={200} value={title} onChange={(event) => setTitle(event.target.value)} /></label>
          <label><Text as="div" size="2" mb="2">{podcast ? 'Short introduction' : 'Tagline'}</Text><TextField.Root aria-label="Short introduction" maxLength={300} value={subtitle} onChange={(event) => setSubtitle(event.target.value)} /></label>
          <label><Text as="div" size="2" mb="2">{podcast ? 'Episode link' : 'Website link'}</Text><TextField.Root aria-label={podcast ? 'Episode link' : 'Website link'} type="url" placeholder="https://" maxLength={2048} value={url} onChange={(event) => setUrl(event.target.value)} />{url && !validUrl && <Text size="1" color="red">Enter an HTTPS link without a username or password.</Text>}</label>
          <label><Text as="div" size="2" mb="2">Description</Text><TextArea aria-label="Description" maxLength={10000} value={description} onChange={(event) => setDescription(event.target.value)} style={{ minHeight: 140 }} /></label>
          <Flex align="center" gap="3"><Text size="2">Audience</Text><Select.Root value={visibility} onValueChange={setVisibility}><Select.Trigger aria-label="Audience" /><Select.Content><Select.Item value="everyone">Everyone</Select.Item><Select.Item value="connections">Connections only</Select.Item></Select.Content></Select.Root></Flex>
          <label><Text as="div" size="2" mb="2">Cover image (optional)</Text><input aria-label="Cover image" type="file" accept="image/*" disabled={busy} onChange={addCover} /></label>
        </>}
      {cover && <Box><img src={cover.preview} alt="Cover preview" style={{ width: '100%', maxHeight: 280, objectFit: 'contain', borderRadius: 12 }} />{!review && <Button variant="ghost" onClick={() => setCover(null)}>Remove cover</Button>}</Box>}
      {error && <Text role="alert" color="red" size="2">{error}</Text>}
      <Flex gap="3">{review && <Button variant="soft" disabled={busy} onClick={() => setReview(false)}>Edit details</Button>}<Button radius="full" disabled={!valid} onClick={review ? publish : () => setReview(true)}>{busy ? 'Please wait…' : review ? 'Publish' : 'Review'}</Button></Flex>
    </Flex>
  </PhoneShell>
}
