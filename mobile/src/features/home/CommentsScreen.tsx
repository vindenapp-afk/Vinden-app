import { useState } from 'react'
import { FlatList, KeyboardAvoidingView, Platform, Pressable } from 'react-native'
import { router } from 'expo-router'
import { Box, Text, TextField, IconButton, Avatar, Icon } from '@hatch/ui'
import { QueryBoundary } from '../../components/QueryBoundary'
import { useAuth } from '../../state/AuthProvider'
import { timeAgo } from '../../services/feed'
import { usePost, useComments, usePostActions } from '../../services/engagement.hooks'

function CommentRow({
  comment,
  isOwn,
  isPostAuthor,
  onLike,
  onDelete,
}: {
  comment: any
  isOwn: boolean
  isPostAuthor: boolean
  onLike: () => void
  onDelete: () => void
}) {
  return (
    <Box
      flexDirection="row"
      gap={3}
      paddingVertical={3}
      borderBottomWidth={1}
      style={{ borderColor: 'rgba(0,0,0,0.06)', marginLeft: comment.depth ? comment.depth * 24 : 0 }}
    >
      <Avatar uri={comment.avatarUrl} name={comment.name} size="sm" />
      <Box flex={1} style={{ minWidth: 0 }}>
        <Box flexDirection="row" alignItems="center" justifyContent="space-between">
          <Box flexDirection="row" alignItems="center" gap={2}>
            <Text variant="bodyStrong">{comment.name}</Text>
            {isPostAuthor ? (
              <Box paddingHorizontal={2} borderRadius="full" style={{ backgroundColor: 'rgba(41,119,255,0.12)' }}>
                <Text variant="caption" color="accentText">Author</Text>
              </Box>
            ) : null}
          </Box>
          {!comment.isDeleted && isOwn ? (
            <Pressable onPress={onDelete} hitSlop={8}>
              <Icon name="trash" size="sm" color="textMuted" />
            </Pressable>
          ) : null}
        </Box>
        <Text variant="body" color={comment.isDeleted ? 'textMuted' : 'text'}>
          {comment.text}
        </Text>
        <Box flexDirection="row" alignItems="center" gap={3} marginTop={1}>
          <Text variant="caption" color="textMuted">{timeAgo(comment.createdAt)}</Text>
          {!comment.isDeleted && (
            <Pressable onPress={onLike} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              <Icon name="heart" size="sm" color={comment.likedByViewer ? 'danger' : 'textMuted'} />
              <Text variant="caption" color="textMuted">{comment.likes}</Text>
            </Pressable>
          )}
        </Box>
      </Box>
    </Box>
  )
}

function CommentsList({ postId }: { postId: string }) {
  const { user } = useAuth()
  const { data: post } = usePost(postId)
  const { data } = useComments(postId)
  const actions = usePostActions(postId)

  return (
    <FlatList
      data={data.comments}
      keyExtractor={(c) => c.id}
      style={{ flex: 1 }}
      contentContainerStyle={{ paddingHorizontal: 16 }}
      ListHeaderComponent={
        <Box paddingBottom={3}>
          <Text variant="caption" color="textMuted">Replying to</Text>
          <Text variant="bodyStrong">{post.name}</Text>
          {post.text ? (
            <Text variant="caption" color="textMuted" numberOfLines={2}>{post.text}</Text>
          ) : null}
        </Box>
      }
      ListEmptyComponent={
        <Box alignItems="center" paddingVertical={9}>
          <Text variant="body" color="textMuted">No comments yet. Be the first.</Text>
        </Box>
      }
      renderItem={({ item }) => (
        <CommentRow
          comment={item}
          isOwn={!!user && item.authorId === user.id}
          isPostAuthor={item.authorId === post.authorId}
          onLike={() => actions.commentLike.mutate({ commentId: item.id, liked: item.likedByViewer })}
          onDelete={() => actions.commentDelete.mutate(item.id)}
        />
      )}
    />
  )
}

function Composer({ postId }: { postId: string }) {
  const actions = usePostActions(postId)
  const [draft, setDraft] = useState('')
  const send = () => {
    const text = draft.trim()
    if (!text) return
    actions.addComment.mutate({ text })
    setDraft('')
  }
  return (
    <Box flexDirection="row" alignItems="center" gap={2} paddingHorizontal={4} paddingVertical={3} borderTopWidth={1} style={{ borderColor: 'rgba(0,0,0,0.08)' }}>
      <Box flex={1}>
        <TextField size={3} placeholder="Write a comment..." value={draft} onChangeText={setDraft} onSubmitEditing={send} />
      </Box>
      <IconButton name="send" accessibilityLabel="Send" disabled={!draft.trim() || actions.addComment.isPending} onPress={send} />
    </Box>
  )
}

export default function CommentsScreen({ id }: { id: string }) {
  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Box flex={1} backgroundColor="bg">
        <Box flexDirection="row" alignItems="center" gap={3} paddingHorizontal={4} paddingVertical={3} borderBottomWidth={1} style={{ borderColor: 'rgba(0,0,0,0.08)' }}>
          <IconButton name="arrowLeft" accessibilityLabel="Back" variant="ghost" color="neutral" onPress={() => router.back()} />
          <Text variant="bodyStrong">Comments</Text>
        </Box>
        <QueryBoundary key={id}>
          <CommentsList postId={id} />
        </QueryBoundary>
        <Composer postId={id} />
      </Box>
    </KeyboardAvoidingView>
  )
}
