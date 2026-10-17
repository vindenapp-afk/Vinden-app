import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Flex, Text, Button, IconButton, Heading, VisuallyHidden } from '@radix-ui/themes'
import { PersonIcon, PlusIcon } from '@radix-ui/react-icons'
import { FileEdit, Briefcase, PenSquare, Mic, CalendarPlus, Rocket } from 'lucide-react'
import PhoneShell from '../../components/PhoneShell.jsx'
import FIcon from '../../components/FIcon.jsx'
import BottomNav from '../../components/BottomNav.jsx'
import BottomSheet from '../../components/BottomSheet.jsx'
import FeedFilterBar from '../../components/FeedFilterBar.jsx'
import PostCard from '../../components/PostCard.jsx'
import QueryBoundary from '../../components/QueryBoundary.jsx'
import ReasonSheet from '../../components/ReasonSheet.jsx'
import { REPORT_REASONS } from '../../services/engagement.js'
import {
  useHomeFeed,
  useReactMutation,
  useDeletePostMutation,
  useToggleSaveMutation,
  useToggleRepostMutation,
  useSharePostMutation,
  useReportPostMutation,
  useMuteAuthorMutation,
} from '../../services/feed.hooks.js'
import { useTotalUnreadMessages } from '../../services/messages.hooks.js'
import { useNotificationCount } from '../../services/notifications.hooks.js'
import { useSocketEvent } from '../../realtime/SocketProvider.jsx'
import { useConnectionActions } from '../../services/connections.hooks.js'
import { useToast } from '../../state/ToastProvider.jsx'
import EmptyState from '../../components/EmptyState.jsx'

const ADD_NEW_OPTIONS = [
  { key: 'post', label: 'New Post', icon: FileEdit, path: '/posts/new', color: 'var(--accent-9)', variant: 'solid' },
  { key: 'work', label: 'Add Work', icon: Briefcase, path: '/work/new' },
  { key: 'blog', label: 'Write a Blog', icon: PenSquare, path: '/write-a-blog' },
  { key: 'podcast', label: 'Add Podcast', icon: Mic, path: '/add-podcast' },
  { key: 'event', label: 'Host Event', icon: CalendarPlus, path: '/host-event' },
  { key: 'product', label: 'Launch Product', icon: Rocket, path: '/launch-product' },
]

// FeedFilterBar ids → backend post_type values. The home feed isn't filterable
// server-side, so this narrows the already-loaded cards.
const FILTER_POST_TYPES = {
  post: ['text', 'media'],
  work: ['work'],
  blog: ['article'],
  event: ['event'],
  short: ['short_video'],
  podcast: ['podcast'],
  product: ['product'],
}

function FeedList({ filter, viewerId }) {
  const navigate = useNavigate()
  const { data, hasNextPage, fetchNextPage, isFetchingNextPage } = useHomeFeed()
  const reactM = useReactMutation()
  const deleteM = useDeletePostMutation()
  const saveM = useToggleSaveMutation()
  const repostM = useToggleRepostMutation()
  const connections = useConnectionActions()
  const toast = useToast()
  const shareM = useSharePostMutation()
  const reportM = useReportPostMutation()
  const muteM = useMuteAuthorMutation()
  const [reportForPost, setReportForPost] = useState(null)

  const allowed = filter ? FILTER_POST_TYPES[filter] : null
  const cards = allowed ? data.cards.filter((c) => allowed.includes(c.postType)) : data.cards

  if (data.isEmpty) {
    return (
      <EmptyState title="Make yourself at home" action="Create your first post" onAction={() => navigate('/posts/new')}
        secondaryAction="Explore communities" onSecondaryAction={() => navigate('/community')}>
        Share what you’re working on, connect with people, or find a community that feels like you.
      </EmptyState>
    )
  }

  return (
    <Flex direction="column">
      {cards.map((post) => (
        <PostCard
          key={post.id}
          post={post}
          isOwn={post.authorId === viewerId}
          onConnect={(authorId) => connections.connect.mutate(authorId, { onError: (err) => toast(err.message || 'Could not connect', { tone: 'error' }) })}
          connecting={connections.connect.isPending}
          onRepost={(postId) => repostM.mutate({ postId })}
          onOpen={(id) => navigate(`/posts/${id}`)}
          onOpenComments={(id) => navigate(`/posts/${id}/comments`)}
          onReact={(postId, key) => reactM.mutate({ postId, reactionType: key })}
          onDelete={(postId) => deleteM.mutate({ postId })}
          onSave={(postId) => saveM.mutate({ postId })}
          onShare={(postId) => shareM.mutate({ postId })}
          onMute={(postId) => muteM.mutate({ postId })}
          onReport={(postId) => setReportForPost(postId)}
        />
      ))}

      {filter && cards.length === 0 && (
        <Flex justify="center" py="4">
          <Text size="1" color="gray">Nothing in this filter yet.</Text>
        </Flex>
      )}

      {hasNextPage ? (
        <Flex justify="center" py="4">
          <Button size="2" variant="soft" disabled={isFetchingNextPage} onClick={() => fetchNextPage()}>
            {isFetchingNextPage ? 'Loading…' : 'Load more'}
          </Button>
        </Flex>
      ) : (
        <Flex justify="center" py="4">
          <Text size="1" color="gray">You&apos;re all caught up ✨</Text>
        </Flex>
      )}

      <ReasonSheet
        open={!!reportForPost}
        onClose={() => setReportForPost(null)}
        title="Report this post"
        placeholder="Tell us what's wrong"
        reasons={REPORT_REASONS}
        submitLabel="Submit report"
        onSubmit={(reason) => {
          reportM.mutate({ postId: reportForPost, reason })
          setReportForPost(null)
        }}
      />
    </Flex>
  )
}

function NavBadge({ count, children, ...props }) {
  return (
    <span style={{ position: 'relative', display: 'inline-flex' }}>
      <IconButton variant="ghost" color="gray" size="2" {...props}>{children}</IconButton>
      {count > 0 && (
        <span
          style={{
            position: 'absolute', top: 0, right: 0, minWidth: 15, height: 15, padding: '0 3px',
            borderRadius: 999, background: 'var(--red-9)', color: 'white', fontSize: 9, fontWeight: 700,
            display: 'flex', alignItems: 'center', justifyContent: 'center', pointerEvents: 'none',
          }}
        >
          {count > 9 ? '9+' : count}
        </span>
      )}
    </span>
  )
}

export default function HomeFeedScreen({ profile }) {
  const navigate = useNavigate()
  const [filter, setFilter] = useState(null)
  const [addNewOpen, setAddNewOpen] = useState(false)
  const unreadMessages = useTotalUnreadMessages(useSocketEvent)
  const unreadNotifications = useNotificationCount(useSocketEvent)

  const avatarBg = profile?.avatar?.type === 'preset' ? profile.avatar.color : 'var(--accent-9)'
  const avatarImg = profile?.avatarUrl || (profile?.avatar?.type === 'upload' ? profile.avatar.src : null)

  return (
    <PhoneShell footer={<BottomNav />}>
      {/* The Figma design has no literal "Home" title on this feed — the
          avatar + greeting stand in for it visually — but the page still
          needs a real level-one heading for assistive tech. */}
      <VisuallyHidden>
        <Heading>Home</Heading>
      </VisuallyHidden>
      <Flex direction="column" px="4" pt="1" style={{ flex: 1 }}>
        <Flex align="center" justify="between" mb="4">
          <Flex align="center" gap="2" className="tap-target" onClick={() => navigate('/profile')}>
            <Flex
              align="center"
              justify="center"
              style={{
                width: 32,
                height: 32,
                borderRadius: '50%',
                background: avatarImg ? `center/cover url(${avatarImg})` : avatarBg,
                flexShrink: 0,
              }}
            >
              {!avatarImg && <PersonIcon width="16" height="16" style={{ color: 'white' }} />}
            </Flex>
            <Text size="4" weight="bold">Hi, {profile?.firstName || 'there'}</Text>
          </Flex>
          <Flex align="center" gap="3">
            <IconButton variant="ghost" color="gray" size="2" aria-label="Search" onClick={() => navigate('/search')}>
              <FIcon name="search" size={24} />
            </IconButton>
            <NavBadge count={unreadNotifications} aria-label="Notifications" onClick={() => navigate('/notifications')}>
              <FIcon name="bell" size={24} />
            </NavBadge>
            <NavBadge count={unreadMessages} aria-label="Messages" onClick={() => navigate('/messages')}>
              <FIcon name="chat" size={24} />
            </NavBadge>
          </Flex>
        </Flex>

        <Flex align="center" justify="between" mb="1">
          <FeedFilterBar active={filter} setActive={setFilter} />
          <Button size="1" mb="3" radius="full" onClick={() => setAddNewOpen(true)}>
            <PlusIcon /> Add New
          </Button>
        </Flex>

        <QueryBoundary>
          <FeedList filter={filter} viewerId={profile?.id} />
        </QueryBoundary>
      </Flex>

      <BottomSheet open={addNewOpen} onClose={() => setAddNewOpen(false)}>
        <Flex direction="column" gap="3" pb="2">
          {ADD_NEW_OPTIONS.map((opt) => {
            const Icon = opt.icon
            return (
              <Flex
                key={opt.key}
                align="center"
                gap="3"
                className="tap-target"
                onClick={() => {
                  setAddNewOpen(false)
                  navigate(opt.path)
                }}
                style={{
                  border: '1px solid var(--gray-5)',
                  borderRadius: 999,
                  padding: '12px 20px',
                  background: opt.variant === 'solid' ? 'var(--accent-9)' : 'transparent',
                }}
              >
                <Icon size={18} color={opt.variant === 'solid' ? 'white' : 'var(--gray-11)'} />
                <Text size="3" weight="medium" style={{ color: opt.variant === 'solid' ? 'white' : 'var(--gray-12)' }}>
                  {opt.label}
                </Text>
              </Flex>
            )
          })}
        </Flex>
      </BottomSheet>
    </PhoneShell>
  )
}
