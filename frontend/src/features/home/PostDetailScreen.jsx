import PublicationLink from '../../components/PublicationLink.jsx'
import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Flex, Text, Box, IconButton, Button, Heading, VisuallyHidden } from '@radix-ui/themes'
import { ArrowLeftIcon, PersonIcon, ChatBubbleIcon } from '@radix-ui/react-icons'
import { Repeat2, MapPin } from 'lucide-react'
import PhoneShell from '../../components/PhoneShell.jsx'
import PostOptionsMenu from '../../components/PostOptionsMenu.jsx'
import ReactionPicker from '../../components/ReactionPicker.jsx'
import ReasonSheet from '../../components/ReasonSheet.jsx'
import QueryBoundary from '../../components/QueryBoundary.jsx'
import { useAuth } from '../../state/AuthProvider.jsx'
import { usePost, usePostActions } from '../../services/engagement.hooks.js'
import { REPORT_REASONS } from '../../services/engagement.js'

function PostDetail() {
  const navigate = useNavigate()
  const { id } = useParams()
  const { user } = useAuth()
  const { data: post } = usePost(id)
  const actions = usePostActions(id)
  const [reportOpen, setReportOpen] = useState(false)

  const isOwn = !!user && post.authorId === user.id

  return (
    <Flex direction="column" pb="6">
      <VisuallyHidden>
        <Heading>Post by {post.name}</Heading>
      </VisuallyHidden>

      <Flex align="center" justify="between" px="4" py="3" flexShrink="0">
        <IconButton variant="ghost" color="gray" onClick={() => navigate(-1)} aria-label="Back">
          <ArrowLeftIcon width="20" height="20" />
        </IconButton>
        <PostOptionsMenu
          isOwn={isOwn}
          saved={post.isSaved}
          onSave={() => actions.toggleSave.mutate()}
          onShare={() => actions.share.mutate()}
          onMute={() => {
            actions.mute.mutate()
            navigate(-1)
          }}
          onReport={() => setReportOpen(true)}
          onEdit={() => navigate('/posts/edit-unavailable')}
          onDelete={() => {
            actions.remove.mutate(undefined, { onSuccess: () => navigate('/home') })
          }}
        />
      </Flex>

      <Flex direction="column" px="4" gap="3">
        <Flex align="center" gap="3">
          <Flex
            align="center"
            justify="center"
            style={{
              width: 44,
              height: 44,
              borderRadius: '50%',
              background: post.avatarUrl ? `center/cover url(${post.avatarUrl})` : post.avatarColor,
              flexShrink: 0,
            }}
          >
            {!post.avatarUrl && <PersonIcon width="20" height="20" style={{ color: 'white' }} />}
          </Flex>
          <Box style={{ minWidth: 0 }}>
            <Text
              size="3"
              weight="bold"
              style={{ display: 'block' }}
              className="tap-target"
              onClick={() => post.authorUsername && navigate(`/profile/${post.authorUsername}`)}
            >
              {post.name}
            </Text>
            <Text size="1" color="gray">
              {[post.role, post.time].filter(Boolean).join(' · ')}
            </Text>
          </Box>
        </Flex>

        {post.title && (
          <Heading as="h2" size="4">{post.title}</Heading>
        )}
        {post.text && (
          <Text size="2" style={{ whiteSpace: 'pre-wrap' }}>{post.text}</Text>
        )}

        {post.location && (
          <Flex align="center" gap="1">
            <MapPin size={13} style={{ color: 'var(--gray-9)' }} />
            <Text size="1" color="gray">{post.location}</Text>
          </Flex>
        )}

      <PublicationLink publication={post.publication} />
        {post.image && (
          <Box
            style={{
              height: 260,
              borderRadius: 'var(--radius-4)',
              background: `center/cover url(${post.image}), var(--gray-3)`,
            }}
          />
        )}

        <Flex align="center" justify="between" mt="2">
          <Flex align="center" gap="4">
            <ReactionPicker
              reaction={post.reaction}
              count={post.likes}
              size={18}
              onChange={(key) => actions.react.mutate(key ?? null)}
            />
            <Flex
              align="center"
              gap="1"
              className="tap-target"
              onClick={() => navigate(`/posts/${id}/comments`)}
            >
              <ChatBubbleIcon width="16" height="16" style={{ color: 'var(--gray-10)' }} />
              <Text size="2" color="gray">{post.comments}</Text>
            </Flex>
          </Flex>
          <Flex
            align="center"
            gap="1"
            className="tap-target"
            onClick={() => actions.toggleRepost.mutate()}
          >
            <Text size="2" color="gray">{post.reposts}</Text>
            <Repeat2 size={18} color={post.isReposted ? 'var(--accent-9)' : 'var(--gray-10)'} />
          </Flex>
        </Flex>
      </Flex>

      <ReasonSheet
        open={reportOpen}
        onClose={() => setReportOpen(false)}
        title="Report this post"
        placeholder="Tell us what's wrong"
        reasons={REPORT_REASONS}
        submitLabel="Submit report"
        onSubmit={(reason) => {
          actions.report.mutate(reason)
          setReportOpen(false)
        }}
      />
    </Flex>
  )
}

export default function PostDetailScreen() {
  const { id } = useParams()
  const navigate = useNavigate()
  return (
    <PhoneShell>
      <QueryBoundary
        key={id}
        fallback={(err, retry) => (
          <Flex direction="column" align="center" justify="center" style={{ flex: 1 }} gap="3">
            <Text color="gray">{err?.message || 'Post not found.'}</Text>
            <Button onClick={() => navigate('/home')}>Back to Home</Button>
            <Button variant="soft" onClick={retry}>Retry</Button>
          </Flex>
        )}
      >
        <PostDetail />
      </QueryBoundary>
    </PhoneShell>
  )
}
