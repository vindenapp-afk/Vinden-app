import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Flex, Text, Box, IconButton, Separator } from '@radix-ui/themes'
import { PersonIcon, ChatBubbleIcon, PlusIcon, ChevronDownIcon } from '@radix-ui/react-icons'
import { Repeat2 } from 'lucide-react'
import PostOptionsMenu from './PostOptionsMenu.jsx'
import ReactionPicker from './ReactionPicker.jsx'

// Maps a post author's display name to a real profile route. Only authors
// that exist in profileData.js resolve to a real profile — everyone else is
// a no-op tap, same scoping decision already made in SearchScreen.
const AUTHOR_PROFILE_IDS = {
  'Ananya Mehta': 'ananya-mehta',
}

export default function PostCard({
  post,
  isOwn,
  onOpen,
  onOpenComments,
  onReact,
  onDelete,
  onOpenProfile,
  onSave,
  onShare,
  onReport,
  onMute,
}) {
  const navigate = useNavigate()
  const [following, setFollowing] = useState(false)
  const [expanded, setExpanded] = useState(false)

  const profileId = AUTHOR_PROFILE_IDS[post.name]

  return (
    <Box py="3" className="tap-target" onClick={() => onOpen?.(post.id)}>
      <Flex align="center" justify="between" mb="2">
        <Flex
          align="center"
          gap="2"
          style={{ minWidth: 0 }}
          onClick={(e) => {
            e.stopPropagation()
            if (!profileId) return
            if (onOpenProfile) onOpenProfile(profileId)
            else navigate(`/profile/${profileId}`)
          }}
        >
          <Flex
            align="center"
            justify="center"
            style={{ width: 40, height: 40, borderRadius: '50%', background: post.avatarColor, flexShrink: 0 }}
          >
            <PersonIcon width="18" height="18" style={{ color: 'white' }} />
          </Flex>
          <Flex direction="column" style={{ minWidth: 0 }}>
            <Text size="2" weight="bold" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {post.name}
            </Text>
            <Text size="1" color="gray" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {post.role} · {post.time}
            </Text>
          </Flex>
        </Flex>
        <Flex align="center" gap="2" flexShrink="0">
          {!isOwn && (
            <IconButton
              size="1"
              radius="full"
              variant={following ? 'soft' : 'solid'}
              color={following ? 'gray' : undefined}
              onClick={(e) => {
                e.stopPropagation()
                setFollowing((f) => !f)
              }}
              aria-label={following ? 'Following' : 'Follow'}
            >
              <PlusIcon style={{ transform: following ? 'rotate(45deg)' : 'none', transition: 'transform 150ms' }} />
            </IconButton>
          )}
          <PostOptionsMenu
            isOwn={isOwn}
            saved={post.isSaved}
            onEdit={() => navigate('/posts/edit-unavailable')}
            onDelete={() => onDelete?.(post.id)}
            onSave={() => onSave?.(post.id)}
            onShare={() => onShare?.(post.id)}
            onReport={() => onReport?.(post.id)}
            onMute={() => onMute?.(post.id)}
          />
        </Flex>
      </Flex>

      <Text size="2" style={{ display: expanded ? 'inline' : '-webkit-box', WebkitLineClamp: expanded ? 'unset' : 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
        {post.text}
      </Text>
      {!expanded && (
        <Flex
          align="center"
          gap="1"
          mt="1"
          className="tap-target"
          onClick={(e) => {
            e.stopPropagation()
            setExpanded(true)
          }}
        >
          <Text size="2" weight="medium">Read more</Text>
          <ChevronDownIcon />
        </Flex>
      )}

      {post.image && (
        <Box mt="3" style={{ height: 200, borderRadius: 'var(--radius-4)', background: post.image }} />
      )}

      <Flex align="center" justify="between" mt="3">
        <Flex align="center" gap="4">
          <ReactionPicker reaction={post.reaction} count={post.likes} onChange={(key) => onReact?.(post.id, key)} />
          <Flex
            align="center"
            gap="1"
            className="tap-target"
            onClick={(e) => {
              e.stopPropagation()
              onOpenComments?.(post.id)
            }}
          >
            <ChatBubbleIcon width="16" height="16" style={{ color: 'var(--gray-10)' }} />
            <Text size="2" color="gray">{post.comments}</Text>
          </Flex>
        </Flex>
        <Flex align="center" gap="1">
          <Text size="2" color="gray">{post.reposts}</Text>
          <Repeat2 size={16} color="var(--gray-10)" />
        </Flex>
      </Flex>
      <Separator size="4" mt="3" />
    </Box>
  )
}
