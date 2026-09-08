import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Flex, Text, Box, IconButton, TextField, Button, Heading } from '@radix-ui/themes'
import { ArrowLeftIcon, PersonIcon, PaperPlaneIcon } from '@radix-ui/react-icons'
import { Heart } from 'lucide-react'
import PhoneShell from '../../components/PhoneShell.jsx'
import { SELF_PROFILE } from '../../data/profileData.js'

function CommentRow({ comment }) {
  const [liked, setLiked] = useState(false)
  const [likes, setLikes] = useState(comment.likes)

  return (
    <Flex gap="3" py="3" style={{ borderBottom: '1px solid var(--gray-3)' }}>
      <Flex
        align="center"
        justify="center"
        style={{ width: 34, height: 34, borderRadius: '50%', background: comment.avatarColor, flexShrink: 0 }}
      >
        <PersonIcon width="15" height="15" style={{ color: 'white' }} />
      </Flex>
      <Box style={{ minWidth: 0, flex: 1 }}>
        <Flex align="center" gap="2">
          <Text size="2" weight="bold">{comment.author}</Text>
          {comment.isAuthor && (
            <Text size="1" style={{ background: 'var(--accent-4)', color: 'var(--accent-11)', padding: '1px 6px', borderRadius: 999 }}>
              Author
            </Text>
          )}
        </Flex>
        <Text size="2" style={{ display: 'block', marginTop: 2 }}>{comment.text}</Text>
        <Flex align="center" gap="3" mt="1">
          <Text size="1" color="gray">{comment.time}</Text>
          <Text size="1" color="gray" weight="medium" className="tap-target">Reply</Text>
          <Flex
            align="center"
            gap="1"
            className="tap-target"
            onClick={() => {
              setLiked((v) => !v)
              setLikes((n) => (liked ? n - 1 : n + 1))
            }}
          >
            <Heart size={13} fill={liked ? '#EF4444' : 'none'} style={{ color: liked ? '#EF4444' : 'var(--gray-9)' }} />
            <Text size="1" color="gray">{likes}</Text>
          </Flex>
        </Flex>
      </Box>
    </Flex>
  )
}

// Dedicated comment thread — matches the Figma "Comment" frame: a flat list
// of comments (the post's own author often pinned first) with a composer
// bar fixed to the bottom. A condensed header ties it back to the post
// being discussed.
export default function CommentsScreen({ profile, posts, setPosts, commentsByPost, setCommentsByPost }) {
  const navigate = useNavigate()
  const { id } = useParams()
  const post = posts.find((p) => p.id === id)
  const [draft, setDraft] = useState('')

  const displayName = profile?.firstName
    ? `${profile.firstName} ${SELF_PROFILE.name.split(' ').slice(1).join(' ')}`.trim()
    : SELF_PROFILE.name

  if (!post) {
    return (
      <PhoneShell>
        <Flex direction="column" align="center" justify="center" style={{ flex: 1 }} gap="3">
          <Text color="gray">Post not found.</Text>
          <Button onClick={() => navigate('/home')}>Back to Home</Button>
        </Flex>
      </PhoneShell>
    )
  }

  const comments = commentsByPost[id] || []

  const send = () => {
    const text = draft.trim()
    if (!text) return
    const newComment = {
      id: `${id}-local-${Date.now()}`,
      author: displayName,
      avatarColor: SELF_PROFILE.avatarColor,
      isAuthor: post.name === displayName,
      text,
      time: 'Now',
      likes: 0,
    }
    setCommentsByPost((prev) => ({ ...prev, [id]: [...(prev[id] || []), newComment] }))
    setPosts((prev) => prev.map((p) => (p.id === id ? { ...p, comments: p.comments + 1 } : p)))
    setDraft('')
  }

  return (
    <PhoneShell
      footer={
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
          <IconButton radius="full" disabled={!draft.trim()} onClick={send} aria-label="Send">
            <PaperPlaneIcon />
          </IconButton>
        </Flex>
      }
    >
      <Flex direction="column" style={{ flex: 1 }}>
        <Flex align="center" gap="3" px="4" py="3" flexShrink="0" style={{ borderBottom: '1px solid var(--gray-4)' }}>
          <IconButton variant="ghost" color="gray" onClick={() => navigate(-1)} aria-label="Back">
            <ArrowLeftIcon width="20" height="20" />
          </IconButton>
          <Heading size="4">Comments</Heading>
        </Flex>

        <Box
          px="4"
          py="3"
          className="tap-target"
          onClick={() => navigate(`/posts/${id}`)}
          style={{ borderBottom: '1px solid var(--gray-4)' }}
        >
          <Flex align="center" gap="2" mb="1">
            <Flex
              align="center"
              justify="center"
              style={{ width: 28, height: 28, borderRadius: '50%', background: post.avatarColor, flexShrink: 0 }}
            >
              <PersonIcon width="13" height="13" style={{ color: 'white' }} />
            </Flex>
            <Text size="2" weight="bold">{post.name}</Text>
          </Flex>
          <Text size="2" color="gray" style={{ display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
            {post.text}
          </Text>
        </Box>

        <Flex direction="column" px="4">
          {comments.length === 0 ? (
            <Flex direction="column" align="center" justify="center" py="8">
              <Text size="2" color="gray">No comments yet. Be the first to say something.</Text>
            </Flex>
          ) : (
            comments.map((c) => <CommentRow key={c.id} comment={c} />)
          )}
        </Flex>
      </Flex>
    </PhoneShell>
  )
}
