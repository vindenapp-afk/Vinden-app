import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Flex, Text, Button, IconButton, Heading, VisuallyHidden } from '@radix-ui/themes'
import { PlusIcon } from '@radix-ui/react-icons'
import { FileEdit, Briefcase } from 'lucide-react'
import PhoneShell from '../../components/PhoneShell.jsx'
import FIcon from '../../components/FIcon.jsx'
import BottomNav from '../../components/BottomNav.jsx'
import BottomSheet from '../../components/BottomSheet.jsx'
import Avatar from '../../components/Avatar.jsx'
import HomeRail from '../../components/HomeRail.jsx'
import { FEED_FILTERS } from '../../data/feedData.js'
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
  { key: 'post', label: 'New post', icon: FileEdit, path: '/posts/new', variant: 'solid' },
  { key: 'work', label: 'Add work', icon: Briefcase, path: '/work/new' },
]

// FeedFilterBar ids → backend post_type values. The home feed isn't filterable
// server-side, so this narrows the already-loaded cards.
const FILTER_POST_TYPES = {
  post: ['text', 'media'],
  work: ['work'],
  job: ['job'],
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
    <div>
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
          <Text size="1" color="gray">You&apos;re all caught up</Text>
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
    </div>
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

  return (
    <PhoneShell footer={<BottomNav />} rail={<HomeRail />}>
      <VisuallyHidden>
        <Heading>Home</Heading>
      </VisuallyHidden>

      {/* Phone header: the desktop top bar covers search, alerts and messages. */}
      <div className="screen-header mobile-only" style={{ paddingLeft: 16 }}>
        <button type="button" onClick={() => navigate('/profile')} aria-label="Your profile" style={{ border: 0, padding: 0, background: 'none', cursor: 'pointer', display: 'flex' }}>
          <Avatar user={profile} src={profile?.avatarUrl || null} size={30} />
        </button>
        <Text size="3" weight="bold" style={{ flex: 1 }}>Home</Text>
        <IconButton variant="ghost" color="gray" size="2" aria-label="Search" onClick={() => navigate('/search')}>
          <FIcon name="search" size={20} />
        </IconButton>
        <NavBadge count={unreadNotifications} aria-label="Notifications" onClick={() => navigate('/notifications')}>
          <FIcon name="bell" size={20} />
        </NavBadge>
        <NavBadge count={unreadMessages} aria-label="Messages" onClick={() => navigate('/messages')}>
          <FIcon name="chat" size={20} />
        </NavBadge>
      </div>

      {/* Composer prompt. */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '12px 16px', borderBottom: '1px solid var(--line)' }}>
        <Avatar user={profile} src={profile?.avatarUrl || null} size={36} />
        <button
          type="button"
          onClick={() => navigate('/posts/new')}
          className="composer-prompt"
        >
          Share an update or what you are building…
        </button>
        <Button size="2" variant="soft" color="gray" className="desktop-only" onClick={() => navigate('/work/new')}>
          <Briefcase size={14} /> Add work
        </Button>
        <IconButton size="2" className="mobile-only" aria-label="Add new" onClick={() => setAddNewOpen(true)}>
          <PlusIcon />
        </IconButton>
      </div>

      <div className="seg" role="toolbar" aria-label="Filter feed">
        <button type="button" aria-pressed={!filter} onClick={() => setFilter(null)}>All</button>
        {FEED_FILTERS.map((f) => (
          <button key={f.id} type="button" aria-pressed={filter === f.id} onClick={() => setFilter(f.id)}>{f.label}</button>
        ))}
      </div>

      <QueryBoundary>
        <FeedList filter={filter} viewerId={profile?.id} />
      </QueryBoundary>

      <BottomSheet open={addNewOpen} onClose={() => setAddNewOpen(false)}>
        <Flex direction="column" gap="2" pb="2">
          {ADD_NEW_OPTIONS.map((opt) => {
            const Icon = opt.icon
            return (
              <Button
                key={opt.key}
                size="3"
                variant={opt.variant === 'solid' ? 'solid' : 'outline'}
                color={opt.variant === 'solid' ? undefined : 'gray'}
                onClick={() => {
                  setAddNewOpen(false)
                  navigate(opt.path)
                }}
                style={{ justifyContent: 'flex-start' }}
              >
                <Icon size={16} /> {opt.label}
              </Button>
            )
          })}
        </Flex>
      </BottomSheet>
    </PhoneShell>
  )
}
