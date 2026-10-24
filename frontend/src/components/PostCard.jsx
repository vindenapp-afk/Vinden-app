import PublicationLink from './PublicationLink.jsx'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Flex, Text, Box, IconButton, Separator } from '@radix-ui/themes'
import { PersonIcon, PlusIcon, ChevronDownIcon } from '@radix-ui/react-icons'
import PostOptionsMenu from './PostOptionsMenu.jsx'
import ReactionPicker from './ReactionPicker.jsx'
import FIcon from './FIcon.jsx'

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
  onConnect,
  connecting,
  onRepost,
}) {
  const navigate = useNavigate()
  const [expanded, setExpanded] = useState(false)
  const [imageFailed, setImageFailed] = useState(false)

  const profileId = post.authorUsername
  const text = post.text || post.summary || ''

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
            style={{ width: 56, height: 56, borderRadius: '50%', background: post.avatarColor, flexShrink: 0, overflow: 'hidden' }}
          >
            {post.avatarUrl ? <img src={post.avatarUrl} alt="" width="56" height="56" style={{ objectFit: 'cover' }} /> : <PersonIcon width="24" height="24" style={{ color: 'white' }} />}
          </Flex>
          <Flex direction="column" style={{ minWidth: 0 }}>
            <Text size="3" weight="medium" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {post.name}
            </Text>
            {post.role && <Text size="1" color="gray" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{post.role}</Text>}
            <Text size="1" color="gray">{post.time}</Text>
          </Flex>
        </Flex>
        <Flex align="center" gap="2" flexShrink="0">
          {!isOwn && post.authorId && onConnect && post.connectionState !== 'accepted' && (
            <IconButton
              size="1"
              radius="full"
              variant="soft"
              disabled={connecting || post.connectionState !== 'none'}
              onClick={(e) => {
                e.stopPropagation()
                onConnect(post.authorId)
              }}
              aria-label={post.connectionState === 'none' ? 'Connect' : 'Connection pending'}
            >
              <PlusIcon />
            </IconButton>
          )}
          <PostOptionsMenu
            contextLabel={post.name ? `post by ${post.name}` : undefined}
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

      {post.title && <Text size="3" weight="bold" style={{ display: 'block', marginBottom: 4 }}>{post.title}</Text>}
      <Text size="2" style={{ display: expanded ? 'inline' : '-webkit-box', WebkitLineClamp: expanded ? 'unset' : 2, WebkitBoxOrient: 'vertical', overflow: 'hidden', overflowWrap: 'anywhere', whiteSpace: 'pre-wrap' }}>
        {text}
      </Text>
      {!expanded && text.length > 140 && (
        <Flex
          align="center"
          gap="1"
          mt="1"
          asChild
          onClick={(e) => {
            e.stopPropagation()
            setExpanded(true)
          }}
        ><button type="button" style={{ border: 0, background: 'transparent', padding: 0, cursor: 'pointer', font: 'inherit' }}>
          <Text size="2" weight="medium">Read more</Text>
          <ChevronDownIcon />
          </button>
        </Flex>
      )}

      <PublicationLink publication={post.publication} />
      {post.image && (
        <Box mt="3" style={{ borderRadius: 6, overflow: 'hidden', background: 'var(--gray-3)' }}>
          {imageFailed ? <Text as="p" size="2" align="center">Image unavailable <button type="button" onClick={(e) => { e.stopPropagation(); setImageFailed(false) }}>Try again</button></Text>
            : <img src={post.image} alt="Post attachment" loading="lazy" onError={() => setImageFailed(true)} style={{ display: 'block', width: '100%', height: 'auto', maxHeight: 620, objectFit: 'contain' }} />}
        </Box>
      )}

      <Flex align="center" justify="between" mt="3">
        <Flex align="center" gap="4">
          <ReactionPicker reaction={post.reaction} count={post.likes} onChange={(key) => onReact?.(post.id, key)} />
          <Flex
            align="center"
            gap="1"
            className="tap-target action-hit"
            onClick={(e) => {
              e.stopPropagation()
              onOpenComments?.(post.id)
            }}
          >
            <FIcon name="comment" size={22} color="var(--gray-12)" />
            <Text size="2" color="gray">{post.comments}</Text>
          </Flex>
        </Flex>
        <Flex align="center" gap="1" asChild><button type="button" className="action-hit" aria-label={post.isReposted ? 'Undo repost' : 'Repost'} disabled={!onRepost} onClick={(e) => { e.stopPropagation(); onRepost?.(post.id) }} style={{ border: 0, background: 'transparent', padding: 0, cursor: 'pointer' }}>
          <Text size="2" color="gray">{post.reposts}</Text>
          <FIcon name="repost" size={22} color={post.isReposted ? 'var(--accent-9)' : 'var(--gray-12)'} />
          </button>
        </Flex>
      </Flex>
      <Separator size="4" mt="3" />
    </Box>
  )
}
