import { useNavigate, useParams } from 'react-router-dom'
import { Flex, Text, Box, IconButton, Button, Heading, VisuallyHidden } from '@radix-ui/themes'
import { ArrowLeftIcon, PersonIcon } from '@radix-ui/react-icons'
import { Repeat2, MapPin } from 'lucide-react'
import PhoneShell from '../../components/PhoneShell.jsx'
import PostOptionsMenu from '../../components/PostOptionsMenu.jsx'
import ReactionPicker from '../../components/ReactionPicker.jsx'
import { SELF_PROFILE } from '../../data/profileData.js'

// Full single-post view — matches the Figma "Full View → Post" frame: back
// + options header, author row, untruncated text, image, then the
// like/comment/repost row (interactive here, same as the feed card).
export default function PostDetailScreen({ profile, posts, setPosts }) {
  const navigate = useNavigate()
  const { id } = useParams()
  const post = posts.find((p) => p.id === id)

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

  const isOwn = post.name === displayName

  const handleReact = (key) => {
    setPosts((prev) =>
      prev.map((p) => {
        if (p.id !== id) return p
        const hadReaction = Boolean(p.reaction)
        const hasReaction = Boolean(key)
        const delta = hasReaction && !hadReaction ? 1 : !hasReaction && hadReaction ? -1 : 0
        return { ...p, reaction: key, likes: Math.max(0, p.likes + delta) }
      })
    )
  }

  const handleDelete = () => {
    setPosts((prev) => prev.filter((p) => p.id !== id))
    navigate('/home')
  }

  return (
    <PhoneShell>
      <VisuallyHidden>
        <Heading>Post by {post.name}</Heading>
      </VisuallyHidden>
      <Flex direction="column" pb="6">
        <Flex align="center" justify="between" px="4" py="3" flexShrink="0">
          <IconButton variant="ghost" color="gray" onClick={() => navigate(-1)} aria-label="Back">
            <ArrowLeftIcon width="20" height="20" />
          </IconButton>
          <PostOptionsMenu isOwn={isOwn} onEdit={() => navigate('/posts/edit-unavailable')} onDelete={handleDelete} />
        </Flex>

        <Flex direction="column" px="4" gap="3">
          <Flex align="center" gap="3">
            <Flex
              align="center"
              justify="center"
              style={{ width: 44, height: 44, borderRadius: '50%', background: post.avatarColor, flexShrink: 0 }}
            >
              <PersonIcon width="20" height="20" style={{ color: 'white' }} />
            </Flex>
            <Box style={{ minWidth: 0 }}>
              <Text size="3" weight="bold" style={{ display: 'block' }}>{post.name}</Text>
              <Text size="1" color="gray">{post.role} · {post.time}</Text>
            </Box>
          </Flex>

          <Text size="2" style={{ whiteSpace: 'pre-wrap' }}>{post.text}</Text>

          {post.location && (
            <Flex align="center" gap="1">
              <MapPin size={13} style={{ color: 'var(--gray-9)' }} />
              <Text size="1" color="gray">{post.location}</Text>
            </Flex>
          )}

          {post.image && (
            <Box style={{ height: 260, borderRadius: 'var(--radius-4)', background: post.image }} />
          )}

          <Flex align="center" justify="between" mt="2">
            <Flex align="center" gap="4">
              <ReactionPicker reaction={post.reaction} count={post.likes} onChange={handleReact} size={18} />
              <Flex align="center" gap="1" className="tap-target" onClick={() => navigate(`/posts/${id}/comments`)}>
                <Text size="2" color="gray">💬</Text>
                <Text size="2" color="gray">{post.comments}</Text>
              </Flex>
            </Flex>
            <Flex align="center" gap="1">
              <Text size="2" color="gray">{post.reposts}</Text>
              <Repeat2 size={18} color="var(--gray-10)" />
            </Flex>
          </Flex>
        </Flex>
      </Flex>
    </PhoneShell>
  )
}
