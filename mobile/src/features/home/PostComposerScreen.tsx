import { useState } from 'react'
import { Image, KeyboardAvoidingView, Platform } from 'react-native'
import { router } from 'expo-router'
import { Box, Text, TextArea, IconButton, Button, Switch, Avatar } from '@hatch/ui'
import { useAuth } from '../../state/AuthProvider'
import { useCreatePost } from '../../services/content.hooks'
import { useMediaUpload } from '../../services/media.hooks'
import { pickImage, type PickedImage } from '../../utils/pickImage'

/**
 * Port of frontend/src/features/home/PostComposerScreen.jsx — text, one
 * optional image (shared media pipeline) and visibility. Community targeting
 * and location are still out of scope.
 */
export default function PostComposerScreen() {
  const { user } = useAuth()
  const createPost = useCreatePost()
  const upload = useMediaUpload()
  const [image, setImage] = useState<PickedImage | null>(null)
  const [text, setText] = useState('')
  const [everyone, setEveryone] = useState(true)
  const [error, setError] = useState('')

  const busy = createPost.isPending || upload.isPending
  const canPost = (text.trim().length > 0 || !!image) && !busy

  const choosePhoto = async () => {
    try {
      const picked = await pickImage()
      if (picked) setImage(picked)
    } catch (err: any) {
      setError(err?.message || 'Could not open your photos.')
    }
  }

  const handlePost = async () => {
    if (!canPost) return
    setError('')
    try {
      const visibility = everyone ? 'everyone' : 'connections'
      let body: Record<string, unknown> = { postType: 'text', contentText: text.trim(), visibility }
      if (image) {
        const { mediaId } = await upload.mutateAsync({ file: image.blob, kind: 'post_media' })
        body = { postType: 'media', contentText: text.trim() || undefined, visibility, mediaIds: [mediaId] }
      }
      createPost.mutate(body as any, {
        onSuccess: () => router.back(),
        onError: (err: any) => setError(err?.message || 'Could not publish the post.'),
      })
    } catch (err: any) {
      setError(err?.message || 'Could not upload the photo.')
    }
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Box flex={1} backgroundColor="bg">
        <Box flexDirection="row" alignItems="center" justifyContent="space-between" paddingHorizontal={4} paddingVertical={3} borderBottomWidth={1} style={{ borderColor: 'rgba(0,0,0,0.08)' }}>
          <IconButton name="close" accessibilityLabel="Close" variant="ghost" color="neutral" onPress={() => router.back()} />
          <Text variant="title">New Post</Text>
          <Button size={2} disabled={!canPost} onPress={handlePost}>
            {busy ? 'Posting…' : 'Post'}
          </Button>
        </Box>

        {error ? (
          <Box paddingHorizontal={4} paddingTop={2}>
            <Text variant="caption" color="dangerText">{error}</Text>
          </Box>
        ) : null}

        <Box flex={1} paddingHorizontal={4} paddingTop={4} gap={3}>
          <Box flexDirection="row" gap={3}>
            <Avatar name={[user?.firstName, user?.lastName].filter(Boolean).join(' ')} size="md" />
            <Box flex={1}>
              <TextArea
                variant="soft"
                size={3}
                placeholder="What do you want to talk about?"
                value={text}
                onChangeText={setText}
                autoFocus
              />
            </Box>
          </Box>

          {image ? (
            <Box>
              <Image source={{ uri: image.uri }} accessibilityLabel="Selected photo" style={{ width: '100%', height: 200, borderRadius: 12 }} resizeMode="cover" />
              <Box style={{ position: 'absolute', top: 8, right: 8 }}>
                <IconButton name="close" accessibilityLabel="Remove photo" variant="solid" color="neutral" onPress={() => setImage(null)} />
              </Box>
            </Box>
          ) : (
            <Button size={2} variant="soft" color="neutral" onPress={choosePhoto}>Add photo</Button>
          )}

          <Box flexDirection="row" alignItems="center" justifyContent="space-between" borderWidth={1} borderRadius="full" paddingHorizontal={4} paddingVertical={2} style={{ borderColor: 'rgba(0,0,0,0.12)', alignSelf: 'flex-start' }}>
            <Text variant="label" style={{ marginRight: 12 }}>{everyone ? 'Everyone' : 'Connections'}</Text>
            <Switch checked={!everyone} onValueChange={(v) => setEveryone(!v)} accessibilityLabel="Restrict audience to connections" />
          </Box>
        </Box>
      </Box>
    </KeyboardAvoidingView>
  )
}
