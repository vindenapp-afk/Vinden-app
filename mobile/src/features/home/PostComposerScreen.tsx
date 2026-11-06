import { type ComponentRef, useRef, useState } from 'react'
import { Image, Keyboard, KeyboardAvoidingView, Platform, Pressable, ScrollView, TextInput, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { router, useLocalSearchParams } from 'expo-router'
import { Text } from '@hatch/ui'
import { BottomSheet } from '../../components/BottomSheet'
import { FIcon } from '../../components/FIcon'
import { useAuth } from '../../state/AuthProvider'
import { useCreatePost } from '../../services/content.hooks'
import { useMediaUpload } from '../../services/media.hooks'
import { pickImage, type PickedImage } from '../../utils/pickImage'
import { CircleAvatar, HOME } from './homeUi'
import { PostAudienceSheet, type PostAudience } from './PostAudienceSheet'

/** Figma Home/+ New Post. System keyboard; existing text/media, draft, location and community API. */
export default function PostComposerScreen() {
  const { community, communityName } = useLocalSearchParams<{ community?: string; communityName?: string }>()
  const { user } = useAuth()
  const insets = useSafeAreaInsets()
  const createPost = useCreatePost()
  const upload = useMediaUpload()
  const input = useRef<ComponentRef<typeof TextInput>>(null)
  const submitLock = useRef(false)
  const [image, setImage] = useState<PickedImage | null>(null)
  const [uploadedImage, setUploadedImage] = useState<{ uri: string; mediaId: string } | null>(null)
  const [text, setText] = useState('')
  const [textHeight, setTextHeight] = useState(40)
  const [audience, setAudience] = useState<PostAudience>({ visibility: 'everyone', ...(community ? { communityId: community, communityName: communityName || 'Community' } : {}) })
  const [audienceOpen, setAudienceOpen] = useState(false)
  const [location, setLocation] = useState('')
  const [locationDraft, setLocationDraft] = useState('')
  const [locationOpen, setLocationOpen] = useState(false)
  const [photoOptionsOpen, setPhotoOptionsOpen] = useState(false)
  const [operation, setOperation] = useState<'published' | 'draft' | null>(null)
  const [error, setError] = useState('')
  const busy = operation !== null
  const hasContent = text.trim().length > 0 || !!image
  const canPost = hasContent && !busy
  const close = () => router.canGoBack() ? router.back() : router.replace('/(tabs)/home')

  const choosePhoto = async (source: 'library' | 'camera' = 'library') => {
    Keyboard.dismiss()
    setError('')
    try {
      const picked = await pickImage({ source })
      if (picked) { setImage(picked); setUploadedImage(null) }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not open your photos.')
    }
  }
  const openLocation = () => { Keyboard.dismiss(); setLocationDraft(location); setLocationOpen(true) }
  const submit = async (status: 'published' | 'draft') => {
    if (!canPost || submitLock.current) return
    submitLock.current = true
    setOperation(status)
    setError('')
    try {
      let mediaId: string | undefined
      if (image) {
        if (uploadedImage?.uri === image.uri) mediaId = uploadedImage.mediaId
        else {
          const result = await upload.mutateAsync({ file: image.blob, kind: 'post_media' })
          mediaId = result.mediaId
          setUploadedImage({ uri: image.uri, mediaId: result.mediaId })
        }
      }
      await createPost.mutateAsync({ postType: image ? 'media' : 'text', contentText: text.trim() || undefined, visibility: audience.visibility, communityId: audience.communityId, location: location.trim() || undefined, status, ...(mediaId ? { mediaIds: [mediaId] } : {}) })
      close()
    } catch (err) {
      setError(err instanceof Error ? err.message : status === 'draft' ? 'Could not save the draft.' : 'Could not publish the post.')
    } finally { submitLock.current = false; setOperation(null) }
  }

  return <KeyboardAvoidingView style={{ flex: 1, backgroundColor: '#ffffff', paddingTop: insets.top }} behavior={Platform.OS === 'ios' ? 'padding' : Platform.OS === 'android' ? 'height' : undefined}>
    <View style={{ height: 41, borderBottomWidth: 1, borderBottomColor: HOME.line, paddingHorizontal: HOME.side, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
      <Pressable disabled={busy} onPress={close} accessibilityRole="button" accessibilityLabel="Close composer" hitSlop={6} style={{ width: 32, height: 32, alignItems: 'center', justifyContent: 'center' }}><FIcon name="close" size={28} color={HOME.dark} /></Pressable>
      <Text style={{ position: 'absolute', left: hasContent ? 60 : 90, right: hasContent ? 126 : 90, textAlign: 'center', fontSize: 19.5, lineHeight: 28, fontFamily: 'Graphik-Medium', color: HOME.dark }}>New Post</Text>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        {hasContent ? <Pressable disabled={busy} onPress={() => submit('draft')} accessibilityRole="button" accessibilityLabel="Save draft" style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: HOME.chipGrayBg, alignItems: 'center', justifyContent: 'center' }}><FIcon name="bookmark" size={20} color={HOME.dark} /></Pressable> : null}
        <Pressable disabled={!canPost} accessibilityRole="button" accessibilityLabel={busy ? operation === 'draft' ? 'Saving draft' : 'Posting' : 'Post'} accessibilityState={{ disabled: !canPost, busy }} onPress={() => submit('published')} style={{ minWidth: 53, height: 32, paddingHorizontal: 12, borderRadius: 16, backgroundColor: canPost ? HOME.blue : HOME.chipGrayBg, alignItems: 'center', justifyContent: 'center' }}><Text style={{ fontSize: 14, lineHeight: 20, fontFamily: 'Graphik-Medium', color: canPost ? '#ffffff' : '#a9acb9' }}>{busy ? operation === 'draft' ? 'Saving…' : 'Posting…' : 'Post'}</Text></Pressable>
      </View>
    </View>
    {error ? <Text accessibilityRole="alert" style={{ marginHorizontal: HOME.side, marginTop: 8, fontSize: 13, lineHeight: 18, color: '#ce2c31' }}>{error}</Text> : null}
    <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: HOME.side }} keyboardShouldPersistTaps="handled">
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 12 }}>
        <CircleAvatar uri={user?.avatarUrl} name={[user?.firstName, user?.lastName].filter(Boolean).join(' ')} size={40} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <TextInput ref={input} accessibilityLabel="Post text" placeholder="What do you want to talk about?" placeholderTextColor={HOME.muted} value={text} onChangeText={setText} editable={!busy} multiline autoFocus maxLength={10000} scrollEnabled={false} onContentSizeChange={event => setTextHeight(Math.max(40, event.nativeEvent.contentSize.height))} style={{ minHeight: 40, height: textHeight, padding: 0, paddingTop: text ? 0 : 8, borderWidth: 0, outlineWidth: 0, outlineColor: 'transparent', fontSize: 15.5, lineHeight: 24, fontFamily: 'Graphik-Regular', color: HOME.dark, textAlignVertical: 'top' }} />
          {image ? <View style={{ marginTop: 16 }}>
            <Image source={{ uri: image.uri }} accessibilityLabel="Selected photo" style={{ width: '100%', aspectRatio: 309 / 180, borderRadius: 8 }} resizeMode="cover" />
            <Pressable disabled={busy} accessibilityRole="button" accessibilityLabel="Remove photo" onPress={() => { setImage(null); setUploadedImage(null) }} style={{ position: 'absolute', top: 12, right: 12, width: 32, height: 32, borderRadius: 16, backgroundColor: HOME.dark, alignItems: 'center', justifyContent: 'center' }}><FIcon name="close" size={22} color="#ffffff" /></Pressable>
            <Pressable disabled={busy} accessibilityRole="button" accessibilityLabel="Photo options" onPress={() => { Keyboard.dismiss(); setPhotoOptionsOpen(true) }} style={{ position: 'absolute', bottom: 12, right: 12, width: 32, height: 32, borderRadius: 16, backgroundColor: HOME.dark, alignItems: 'center', justifyContent: 'center' }}><FIcon name="dots" size={24} color="#ffffff" /></Pressable>
          </View> : null}
          {image || location ? <Pressable disabled={busy} onPress={openLocation} accessibilityRole="button" accessibilityLabel={location ? 'Edit location' : 'Add location'} style={{ marginTop: 12, alignSelf: 'flex-start', maxWidth: '100%', height: 24, borderRadius: 8, paddingHorizontal: 8, flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: HOME.chipBlueBg }}><FIcon name="location" size={16} color={HOME.blueText} /><Text numberOfLines={1} style={{ flexShrink: 1, fontSize: 12, lineHeight: 18, fontFamily: 'Graphik-Medium', color: HOME.blueText }}>{location || 'Add location'}</Text></Pressable> : null}
        </View>
      </View>
    </ScrollView>
    <View style={{ paddingHorizontal: HOME.side, paddingBottom: 16, paddingTop: 8 }}>
      <Pressable disabled={busy} onPress={() => { Keyboard.dismiss(); setAudienceOpen(true) }} accessibilityRole="button" accessibilityLabel="Choose where to post" style={{ alignSelf: 'flex-start', maxWidth: '100%', height: 32, borderRadius: 16, borderWidth: 1, borderColor: '#8da4ef', flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12 }}><Text numberOfLines={1} style={{ flexShrink: 1, fontSize: 12, lineHeight: 18, color: HOME.blue }}>{audience.communityName || (audience.visibility === 'everyone' ? 'Everyone' : 'Connections')}</Text><FIcon name="chevronDown" size={16} color={HOME.blue} /></Pressable>
    </View>
    <View style={{ height: 52 + insets.bottom, paddingBottom: insets.bottom, backgroundColor: '#eeeff2', paddingHorizontal: HOME.side, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-around' }}>
      <Pressable disabled={busy} onPress={() => input.current?.focus()} accessibilityRole="button" accessibilityLabel="Write text" style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}><Text style={{ fontSize: 21, color: HOME.dark }}>Aa</Text></Pressable>
      <Pressable disabled={busy} onPress={() => choosePhoto()} accessibilityRole="button" accessibilityLabel="Add photo" style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}><FIcon name="image" size={26} color={HOME.dark} /></Pressable>
      {Platform.OS !== 'web' ? <Pressable disabled={busy} onPress={() => choosePhoto('camera')} accessibilityRole="button" accessibilityLabel="Take photo" style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}><FIcon name="camera" size={26} color={HOME.dark} /></Pressable> : null}
      <Pressable disabled={busy} onPress={openLocation} accessibilityRole="button" accessibilityLabel="Add post location" style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}><FIcon name="location" size={26} color={HOME.dark} /></Pressable>
    </View>
    <PostAudienceSheet visible={audienceOpen} audience={audience} onChange={setAudience} onClose={() => setAudienceOpen(false)} />
    <BottomSheet visible={locationOpen} onClose={() => setLocationOpen(false)}>
      <View style={{ paddingHorizontal: HOME.side, marginTop: 22, gap: 16 }}>
        <Text style={{ fontSize: 18, fontFamily: 'Graphik-Medium', color: HOME.dark }}>Add location</Text>
        <TextInput accessibilityLabel="Location" value={locationDraft} onChangeText={setLocationDraft} maxLength={120} placeholder="City or place" placeholderTextColor={HOME.muted} style={{ height: 40, borderWidth: 1, borderColor: HOME.line, borderRadius: 6, paddingHorizontal: 16, fontSize: 14, fontFamily: 'Graphik-Regular', color: HOME.dark }} />
        <Pressable accessibilityRole="button" accessibilityLabel="Save location" onPress={() => { setLocation(locationDraft.trim()); setLocationOpen(false); Keyboard.dismiss() }} style={{ alignSelf: 'flex-end', height: 32, borderRadius: 8, paddingHorizontal: 16, backgroundColor: HOME.blue, justifyContent: 'center' }}><Text style={{ fontSize: 14, fontFamily: 'Graphik-Medium', color: '#ffffff' }}>Done</Text></Pressable>
      </View>
    </BottomSheet>
    <BottomSheet visible={photoOptionsOpen} onClose={() => setPhotoOptionsOpen(false)}>
      <View style={{ paddingHorizontal: HOME.side, marginTop: 22, gap: 16 }}>
        <Pressable accessibilityRole="button" onPress={() => { setPhotoOptionsOpen(false); choosePhoto() }}><Text style={{ fontSize: 16, color: HOME.dark }}>Replace photo</Text></Pressable>
        <Pressable accessibilityRole="button" onPress={() => { setPhotoOptionsOpen(false); setImage(null); setUploadedImage(null) }}><Text style={{ fontSize: 16, color: '#ce2c31' }}>Remove photo</Text></Pressable>
      </View>
    </BottomSheet>
  </KeyboardAvoidingView>
}
