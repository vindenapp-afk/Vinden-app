import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import {
  Flex,
  Text,
  Box,
  IconButton,
  Button,
  TextField,
  DropdownMenu,
} from '@radix-ui/themes'
import { ArrowLeftIcon, PersonIcon, PaperPlaneIcon, DotsHorizontalIcon } from '@radix-ui/react-icons'
import { Heart } from 'lucide-react'
import PhoneShell from '../../components/PhoneShell.jsx'
import ReasonSheet from '../../components/ReasonSheet.jsx'
import QueryBoundary from '../../components/QueryBoundary.jsx'
import { timeAgo, avatarColorFor } from '../../services/feed.js'
import { REPORT_REASONS } from '../../services/engagement.js'
import { usePost, useComments, usePostActions } from '../../services/engagement.hooks.js'
import { useAuth } from '../../state/AuthProvider.jsx'
import { goBack } from '../../utils/goBack.js'

function CommentRow({ comment, isOwn, isPostAuthor, onLike, onDelete, onReport }) {
  return (
    <Flex
      gap="3"
      py="3"
      style={{
        borderBottom: '1px solid var(--gray-3)',
        marginLeft: comment.depth ? comment.depth * 24 : 0,
      }}
    >
      <Flex
        align="center"
        justify="center"
        style={{
          width: 34,
          height: 34,
          borderRadius: '50%',
          background: comment.avatarUrl
            ? `center/cover url(${comment.avatarUrl})`
            : avatarColorFor(comment.authorId || comment.id),
          flexShrink: 0,
        }}
      >
        {!comment.avatarUrl && <PersonIcon width="15" height="15" style={{ color: 'white' }} />}
      </Flex>
      <Box style={{ minWidth: 0, flex: 1 }}>
        <Flex align="center" justify="between">
          <Flex align="center" gap="2">
            <Text size="2" weight="bold">{comment.name}</Text>
            {isPostAuthor && (
              <Text
                size="1"
                style={{ background: 'var(--accent-4)', color: 'var(--accent-11)', padding: '1px 6px', borderRadius: 999 }}
              >
                Author
              </Text>
            )}
          </Flex>
          {!comment.isDeleted && (
            <DropdownMenu.Root>
              <DropdownMenu.Trigger>
                <IconButton size="1" variant="ghost" color="gray" aria-label="Comment options">
                  <DotsHorizontalIcon />
                </IconButton>
              </DropdownMenu.Trigger>
              <DropdownMenu.Content align="end">
                <DropdownMenu.Item
                  onClick={() => navigator.clipboard?.writeText(window.location.href)}
                >
                  Copy link
                </DropdownMenu.Item>
                {isOwn ? (
                  <DropdownMenu.Item color="red" onClick={onDelete}>Delete</DropdownMenu.Item>
                ) : (
                  <DropdownMenu.Item color="red" onClick={onReport}>Report</DropdownMenu.Item>
                )}
              </DropdownMenu.Content>
            </DropdownMenu.Root>
          )}
        </Flex>
        <Text size="2" color={comment.isDeleted ? 'gray' : undefined} style={{ display: 'block', marginTop: 2 }}>
          {comment.text}
        </Text>
        <Flex align="center" gap="3" mt="1">
          <Text size="1" color="gray">{timeAgo(comment.createdAt)}</Text>
          {!comment.isDeleted && (
            <Flex align="center" gap="1" className="tap-target" onClick={onLike}>
              <Heart
                size={13}
                fill={comment.likedByViewer ? '#EF4444' : 'none'}
                style={{ color: comment.likedByViewer ? '#EF4444' : 'var(--gray-9)' }}
              />
              <Text size="1" color="gray">{comment.likes}</Text>
            </Flex>
          )}
        </Flex>
      </Box>
    </Flex>
  )
}

function CommentsList({ postId }) {
  const { user } = useAuth()
  const { data: post } = usePost(postId)
  const { data, hasNextPage, fetchNextPage, isFetchingNextPage } = useComments(postId)
  const actions = usePostActions(postId)
  const [reportFor, setReportFor] = useState(null)

  return (
    <>
      <Box px="4">
        <Text size="1" color="gray">Replying to</Text>
        <Text size="2" weight="medium" style={{ display: 'block' }}>{post.name}</Text>
        {post.text && (
          <Text size="1" color="gray" style={{ display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
            {post.text}
          </Text>
        )}
      </Box>

      <Flex direction="column" px="4">
        {data.comments.length === 0 && (
          <Flex justify="center" py="6">
            <Text size="2" color="gray">No comments yet. Be the first.</Text>
          </Flex>
        )}
        {data.comments.map((c) => (
          <CommentRow
            key={c.id}
            comment={c}
            isOwn={!!user && c.authorId === user.id}
            isPostAuthor={c.authorId === post.authorId}
            onLike={() => actions.commentLike.mutate({ commentId: c.id, liked: c.likedByViewer })}
            onDelete={() => actions.commentDelete.mutate(c.id)}
            onReport={() => setReportFor(c.id)}
          />
        ))}
        {hasNextPage && (
          <Flex justify="center" py="3">
            <Button size="2" variant="soft" disabled={isFetchingNextPage} onClick={() => fetchNextPage()}>
              {isFetchingNextPage ? 'Loading…' : 'Load more comments'}
            </Button>
          </Flex>
        )}
      </Flex>

      <ReasonSheet
        open={!!reportFor}
        onClose={() => setReportFor(null)}
        title="Report this comment"
        placeholder="Tell us what's wrong"
        reasons={REPORT_REASONS}
        submitLabel="Submit report"
        onSubmit={(reason) => {
          actions.commentReport.mutate({ commentId: reportFor, reason })
          setReportFor(null)
        }}
      />
    </>
  )
}

function Composer({ postId }) {
  const actions = usePostActions(postId)
  const [draft, setDraft] = useState('')
  const send = () => {
    const text = draft.trim()
    if (!text) return
    actions.addComment.mutate({ text })
    setDraft('')
  }
  return (
    <Flex align="center" gap="2" px="4" py="3" style={{ borderTop: '1px solid var(--gray-4)' }} flexShrink="0">
      <TextField.Root
        size="3"
        placeholder="Write a comment..."
        aria-label="Comment"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') send()
        }}
        style={{ flex: 1 }}
      />
      <IconButton
       
        disabled={!draft.trim() || actions.addComment.isPending}
        onClick={send}
        aria-label="Send"
      >
        <PaperPlaneIcon />
      </IconButton>
    </Flex>
  )
}

export default function CommentsScreen() {
  const navigate = useNavigate()
  const { id } = useParams()
  return (
    <PhoneShell footer={<Composer postId={id} />}>
      <Flex direction="column" style={{ flex: 1 }}>
        <Flex
          align="center"
          gap="3"
          px="4"
          py="3"
          flexShrink="0"
          style={{ borderBottom: '1px solid var(--gray-4)' }}
        >
          <IconButton variant="ghost" color="gray" onClick={() => goBack(navigate)} aria-label="Back">
            <ArrowLeftIcon width="20" height="20" />
          </IconButton>
          <Text size="3" weight="bold">Comments</Text>
        </Flex>
        <QueryBoundary key={id}>
          <CommentsList postId={id} />
        </QueryBoundary>
      </Flex>
    </PhoneShell>
  )
}
