import { useRef, useState } from 'react'
import { Image, KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native'
import { router } from 'expo-router'
import { Text } from '@hatch/ui'
import { Header, Label, Field, Pill, Notice, C } from '../communities/communityUi'
import { useCreatePost } from '../../services/content.hooks'
import { useMediaUpload } from '../../services/media.hooks'
import { pickImage } from '../../utils/pickImage'

export default function PublicationComposerScreen({ kind }: { kind: 'podcast' | 'product' }) {
  const create = useCreatePost(), upload = useMediaUpload(), lock = useRef(false)
  const [title, setTitle] = useState(''), [subtitle, setSubtitle] = useState(''), [description, setDescription] = useState(''), [url, setUrl] = useState('')
  const [review, setReview] = useState(false), [connectionsOnly, setConnectionsOnly] = useState(false), [error, setError] = useState('')
  const [cover, setCover] = useState<{ id: string; uri: string } | null>(null)
  const podcast = kind === 'podcast', busy = create.isPending || upload.isPending
  let validUrl = false
  try { const parsed = new URL(url); validUrl = parsed.protocol === 'https:' && !parsed.username && !parsed.password } catch { /* displayed below */ }
  const valid = !!title.trim() && validUrl && !busy
  async function addCover() {
    setError('')
    try { const picked = await pickImage(); if (!picked) return; const result = await upload.mutateAsync({ file: picked.blob, kind: 'post_media' }); setCover({ id: result.mediaId, uri: picked.uri }) }
    catch (err: any) { setError(err.message || 'Could not upload the cover image.') }
  }
  async function publish() {
    if (!valid || lock.current) return
    lock.current = true; setError('')
    try {
      const result = await create.mutateAsync({ postType: kind, contentText: description.trim(), visibility: connectionsOnly ? 'connections' : 'everyone', status: 'published', publication: { kind, title: title.trim(), subtitle: subtitle.trim(), url: url.trim() }, ...(cover ? { mediaIds: [cover.id] } : {}) })
      router.replace(('/posts/' + result.id) as any)
    } catch (err: any) { setError(err.message || 'Could not publish. Your details are kept so you can retry.') }
    finally { lock.current = false }
  }
  return <KeyboardAvoidingView style={{ flex: 1, backgroundColor: 'white' }} behavior={Platform.OS === 'ios' ? 'padding' : Platform.OS === 'android' ? 'height' : undefined}>
    <Header title={podcast ? 'Add Podcast' : 'Launch Product'} fallback="/home" close />
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, gap: 20, paddingBottom: 40 }}>
      <Text style={{ color: C.muted }}>{podcast ? 'Share an episode from your podcast host.' : 'Share what you’ve built and invite people to try it.'}</Text>
      {review ? <View style={{ gap: 12 }}><Label size={24}>{title}</Label><Text>{subtitle}</Text><Text>{description}</Text><Text style={{ color: C.blue }}>{url}</Text><Text>Audience: {connectionsOnly ? 'Connections only' : 'Everyone'}</Text></View> : <>
        <View style={{ gap: 8 }}><Label>{podcast ? 'Episode title' : 'Product name'}</Label><Field accessibilityLabel={podcast ? 'Episode title' : 'Product name'} value={title} onChangeText={setTitle} maxLength={200} /></View>
        <View style={{ gap: 8 }}><Label>{podcast ? 'Short introduction' : 'Tagline'}</Label><Field accessibilityLabel="Short introduction" value={subtitle} onChangeText={setSubtitle} maxLength={300} /></View>
        <View style={{ gap: 8 }}><Label>{podcast ? 'Episode link' : 'Website link'}</Label><Field accessibilityLabel={podcast ? 'Episode link' : 'Website link'} value={url} onChangeText={setUrl} maxLength={2048} autoCapitalize="none" keyboardType="url" placeholder="https://" />{!!url && !validUrl && <Notice error message="Enter an HTTPS link without a username or password." />}</View>
        <View style={{ gap: 8 }}><Label>Description</Label><Field accessibilityLabel="Description" value={description} onChangeText={setDescription} maxLength={10000} multiline /></View>
        <Pill tone="soft" label={'Audience: ' + (connectionsOnly ? 'Connections only' : 'Everyone')} onPress={() => setConnectionsOnly(!connectionsOnly)} />
        <Pill tone="soft" label={upload.isPending ? 'Uploading…' : cover ? 'Change cover' : 'Add cover image'} onPress={() => { void addCover() }} disabled={busy} />
      </>}
      {cover && <View style={{ gap: 10 }}><Image source={{ uri: cover.uri }} style={{ width: '100%', height: 220, borderRadius: 12 }} resizeMode="contain" />{!review && <Pill tone="soft" label="Remove cover" onPress={() => setCover(null)} />}</View>}
      {!!error && <Notice error message={error} />}
      {review && <Pill tone="soft" label="Edit details" onPress={() => setReview(false)} disabled={busy} />}
      <Pill label={busy ? 'Please wait…' : review ? 'Publish' : 'Review'} disabled={!valid} onPress={review ? () => { void publish() } : () => setReview(true)} />
    </ScrollView>
  </KeyboardAvoidingView>
}
