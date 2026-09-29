import { useState } from 'react'
import { KeyboardAvoidingView, Platform } from 'react-native'
import { router } from 'expo-router'
import { Box, Text, TextArea, IconButton, Button, Switch, Avatar } from '@hatch/ui'
import { useAuth } from '../../state/AuthProvider'
import { useCreatePost } from '../../services/content.hooks'

/**
 * Port of frontend/src/features/home/PostComposerScreen.jsx — scoped to text
 * + visibility only, matching the web app's own original M1 milestone
 * (media upload, community targeting, and location are later milestones:
 * M8's media pipeline, M3's communities, and general polish respectively).
 */
export default function PostComposerScreen() {
  const { user } = useAuth()
  const createPost = useCreatePost()
  const [text, setText] = useState('')
  const [everyone, setEveryone] = useState(true)
  const [error, setError] = useState('')

  const canPost = text.trim().length > 0 && !createPost.isPending

  const handlePost = () => {
    if (!canPost) return
    setError('')
    createPost.mutate(
      { postType: 'text', contentText: text.trim(), visibility: everyone ? 'everyone' : 'connections' },
      {
        onSuccess: () => router.back(),
        onError: (err: any) => setError(err?.message || 'Could not publish the post.'),
      },
    )
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Box flex={1} backgroundColor="bg">
        <Box flexDirection="row" alignItems="center" justifyContent="space-between" paddingHorizontal={4} paddingVertical={3} borderBottomWidth={1} style={{ borderColor: 'rgba(0,0,0,0.08)' }}>
          <IconButton name="close" accessibilityLabel="Close" variant="ghost" color="neutral" onPress={() => router.back()} />
          <Text variant="title">New Post</Text>
          <Button size={2} disabled={!canPost} onPress={handlePost}>
            {createPost.isPending ? 'Posting…' : 'Post'}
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

          <Box flexDirection="row" alignItems="center" justifyContent="space-between" borderWidth={1} borderRadius="full" paddingHorizontal={4} paddingVertical={2} style={{ borderColor: 'rgba(0,0,0,0.12)', alignSelf: 'flex-start' }}>
            <Text variant="label" style={{ marginRight: 12 }}>{everyone ? 'Everyone' : 'Connections'}</Text>
            <Switch checked={!everyone} onValueChange={(v) => setEveryone(!v)} accessibilityLabel="Restrict audience to connections" />
          </Box>
        </Box>
      </Box>
    </KeyboardAvoidingView>
  )
}
