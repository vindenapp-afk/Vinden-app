import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Flex, Text, Heading, Box, IconButton, Button, DropdownMenu, Badge } from '@radix-ui/themes'
import { ArrowLeftIcon, DotsHorizontalIcon, Pencil1Icon } from '@radix-ui/react-icons'
import { Flag, LogOut, ShieldCheck, Lock } from 'lucide-react'
import PhoneShell from '../../components/PhoneShell.jsx'
import PostCard from '../../components/PostCard.jsx'
import EventCard from '../../components/EventCard.jsx'
import Chip from '../../components/Chip.jsx'
import ReasonSheet from '../../components/ReasonSheet.jsx'
import QueryBoundary from '../../components/QueryBoundary.jsx'
import { useAuth } from '../../state/AuthProvider.jsx'
import {
  useCommunity,
  useCommunityFeed,
  useCommunityActions,
} from '../../services/communities.hooks.js'
import { useCommunityEvents } from '../../services/events.hooks.js'

const LEAVE_REASONS = [
  'Not relevant to me anymore',
  'Too many notifications',
  'Found a better community',
  'Privacy concerns',
  'Other',
]

const REPORT_REASONS = [
  'Spam or misleading content',
  'Harassment or hate speech',
  'Inappropriate content',
  'Scam or fraud',
  'Other',
]

const WHO_CAN_POST_LABEL = {
  everyone: 'Everyone can post',
  approved: 'Approved members can post',
  admins: 'Only admins can post',
}

function FeedTab({ id, navigate }) {
  const { data } = useCommunityFeed(id)
  if (data.isEmpty || data.cards.length === 0) {
    return (
      <Flex direction="column" align="center" justify="center" py="8" gap="2">
        <Text size="2" color="gray" align="center">No posts yet in this community.</Text>
      </Flex>
    )
  }
  return (
    <Flex direction="column" pt="2" pb="4">
      {data.cards.map((card) => (
        <PostCard
          key={card.id}
          post={card}
          onOpen={(pid) => navigate(`/posts/${pid}`)}
          onOpenComments={(pid) => navigate(`/posts/${pid}/comments`)}
        />
      ))}
    </Flex>
  )
}

function EventsTab({ id, canHost, navigate }) {
  const { data } = useCommunityEvents(id)
  return (
    <Flex direction="column" gap="3" pt="2" pb="4">
      {canHost && (
        <Button size="2" variant="soft" onClick={() => navigate(`/host-event?community=${id}`)}>
          Host an event
        </Button>
      )}
      {data.events.length === 0 ? (
        <Flex direction="column" align="center" justify="center" py="8" gap="2">
          <Text size="2" color="gray" align="center">No events from this community yet.</Text>
        </Flex>
      ) : (
        data.events.map((e) => (
          <EventCard key={e.id} event={e} variant="full" onOpen={() => navigate(`/events/${e.id}`)} />
        ))
      )}
    </Flex>
  )
}

function AboutTab({ community, isAdmin, navigate }) {
  return (
    <Flex direction="column" gap="5" pt="2" pb="4">
      <Box>
        <Heading as="h2" size="3" mb="2">About</Heading>
        <Text size="2" color="gray">{community.description || 'No description yet.'}</Text>
      </Box>

      <Flex direction="column" gap="2">
        {community.category && (
          <Flex align="center" justify="between">
            <Text size="2" color="gray">Category</Text>
            <Text size="2" weight="medium">{community.category}</Text>
          </Flex>
        )}
        <Flex align="center" justify="between">
          <Text size="2" color="gray">Visibility</Text>
          <Text size="2" weight="medium" style={{ textTransform: 'capitalize' }}>{community.visibility}</Text>
        </Flex>
        <Flex align="center" justify="between">
          <Text size="2" color="gray">Posting access</Text>
          <Text size="2" weight="medium">{WHO_CAN_POST_LABEL[community.whoCanPost] || 'Everyone can post'}</Text>
        </Flex>
      </Flex>

      {isAdmin && (
        <Box style={{ border: '1px solid var(--accent-6)', background: 'var(--accent-2)', borderRadius: 'var(--radius-3)', padding: 14 }}>
          <Flex align="center" gap="2" mb="1">
            <ShieldCheck size={16} style={{ color: 'var(--accent-9)' }} />
            <Text size="2" weight="bold">You manage this community</Text>
          </Flex>
          <Text size="1" color="gray" style={{ display: 'block', marginBottom: 10 }}>
            Open the Moderator Panel to handle reports, roles, and analytics.
          </Text>
          <Button size="2" variant="soft" onClick={() => navigate(`/community/${community.id}/moderator`)}>
            <ShieldCheck size={14} /> Moderator Panel
          </Button>
        </Box>
      )}

      {community.guidelines.length > 0 && (
        <Box>
          <Heading as="h2" size="3" mb="2">Community Guidelines</Heading>
          <Flex direction="column" gap="2" mt="1">
            {community.guidelines.map((g, i) => (
              <Flex key={i} gap="2" align="start">
                <Text size="2" color="gray">•</Text>
                <Text size="2" color="gray">{g}</Text>
              </Flex>
            ))}
          </Flex>
        </Box>
      )}
    </Flex>
  )
}

function CommunityView({ id }) {
  const navigate = useNavigate()
  const { user } = useAuth()
  const { data: community } = useCommunity(id)
  const actions = useCommunityActions(id)

  const [tab, setTab] = useState('Feed')
  const [leaveOpen, setLeaveOpen] = useState(false)
  const [reportOpen, setReportOpen] = useState(false)
  const [reportedNote, setReportedNote] = useState(false)

  const isAdmin = community.myRole === 'admin' || community.createdBy === user?.id
  const joined = community.joined

  const handleJoin = () => actions.join.mutate()
  const handleLeave = (reason) => {
    actions.leave.mutate(reason, {
      onSuccess: () => {
        setLeaveOpen(false)
        navigate('/community')
      },
    })
  }
  const handleReport = (reason) => {
    actions.report.mutate(
      { reason },
      {
        onSuccess: () => {
          setReportOpen(false)
          setReportedNote(true)
          setTimeout(() => setReportedNote(false), 3000)
        },
      },
    )
  }

  // Private community the viewer can't see into yet.
  if (community.limited) {
    return (
      <Flex direction="column" px="5" pt="6" gap="4" align="center">
        <Lock size={32} color="var(--gray-8)" />
        <Heading size="5" align="center">{community.name}</Heading>
        <Text size="2" color="gray" align="center">{community.description}</Text>
        <Text size="1" color="gray">{community.memberCountLabel}</Text>
        <Button
          size="3"
          disabled={community.joinRequestPending || actions.join.isPending}
          onClick={handleJoin}
        >
          {community.joinRequestPending ? 'Request pending' : 'Request to Join'}
        </Button>
        <Button variant="ghost" color="gray" onClick={() => navigate('/community')}>Back to Communities</Button>
      </Flex>
    )
  }

  return (
    <>
      <Flex direction="column" pb="6">
        <Flex align="center" justify="between" px="5" py="3" flexShrink="0">
          <IconButton variant="ghost" color="gray" onClick={() => navigate(-1)} aria-label="Back">
            <ArrowLeftIcon width="20" height="20" />
          </IconButton>
          <Text size="3" weight="medium" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 140 }}>
            {community.name}
          </Text>
          <Flex align="center" gap="1">
          {joined && (
            <IconButton
              variant="ghost"
              color="gray"
              aria-label="New post"
              onClick={() => navigate(`/posts/new?community=${community.id}`)}
            >
              <Pencil1Icon width="18" height="18" />
            </IconButton>
          )}
          <DropdownMenu.Root>
            <DropdownMenu.Trigger>
              <IconButton variant="ghost" color="gray" aria-label="More">
                <DotsHorizontalIcon width="18" height="18" />
              </IconButton>
            </DropdownMenu.Trigger>
            <DropdownMenu.Content align="end">
              {isAdmin && (
                <>
                  <DropdownMenu.Item onClick={() => navigate(`/community/${community.id}/moderator`)}>
                    <ShieldCheck size={14} /> Moderator Panel
                  </DropdownMenu.Item>
                  <DropdownMenu.Separator />
                </>
              )}
              <DropdownMenu.Item color="red" onClick={() => setReportOpen(true)}>
                <Flag size={14} /> Report an Issue
              </DropdownMenu.Item>
              {joined && !isAdmin && (
                <DropdownMenu.Item color="red" onClick={() => setLeaveOpen(true)}>
                  <LogOut size={14} /> Leave Community
                </DropdownMenu.Item>
              )}
            </DropdownMenu.Content>
          </DropdownMenu.Root>
          </Flex>
        </Flex>

        <Box style={{ height: 120, background: community.cover, flexShrink: 0 }} />

        <Flex direction="column" px="5" pt="4" gap="3">
          {reportedNote && (
            <Box style={{ background: 'var(--green-3)', border: '1px solid var(--green-6)', borderRadius: 'var(--radius-3)', padding: 10 }}>
              <Text size="2" color="green">Thanks — our team will look into it.</Text>
            </Box>
          )}

          <Flex align="center" gap="2">
            <Heading size="5">{community.name}</Heading>
            {community.visibility === 'private' && <Badge color="gray" variant="soft" radius="full"><Lock size={11} /> Private</Badge>}
          </Flex>
          <Text size="2" color="gray">{community.description}</Text>

          <Flex align="center" gap="3" className="tap-target" onClick={() => navigate(`/community/${community.id}/members`)}>
            <Text size="2" color="gray">{community.memberCountLabel}</Text>
          </Flex>

          {community.tags.length > 0 && (
            <Flex gap="2" wrap="wrap">
              {community.tags.map((t) => (
                <Chip key={t} label={t} selected={false} />
              ))}
            </Flex>
          )}

          <Button
            size="3"
            variant={joined ? 'soft' : 'solid'}
            color={joined ? 'gray' : community.color}
            disabled={actions.join.isPending || actions.leave.isPending || community.joinRequestPending}
            onClick={joined ? (isAdmin ? undefined : () => setLeaveOpen(true)) : handleJoin}
          >
            {joined
              ? (isAdmin ? 'Joined · Admin' : 'Joined')
              : community.joinRequestPending
                ? 'Request pending'
                : community.visibility === 'private'
                  ? 'Request to Join'
                  : 'Join Community'}
          </Button>

          <Flex align="center" gap="5" pt="1" style={{ borderBottom: '1px solid var(--gray-4)', overflowX: 'auto' }} className="no-scrollbar">
            {['Feed', 'Events', 'About'].map((t) => (
              <Text
                key={t}
                size="2"
                weight="bold"
                className="tap-target"
                onClick={() => setTab(t)}
                style={{
                  color: tab === t ? 'var(--accent-9)' : 'var(--gray-11)',
                  paddingBottom: 8,
                  borderBottom: tab === t ? '2px solid var(--accent-9)' : '2px solid transparent',
                  flexShrink: 0,
                  whiteSpace: 'nowrap',
                }}
              >
                {t}
              </Text>
            ))}
          </Flex>

          {tab === 'Feed' && (
            <QueryBoundary key={`feed-${id}`}>
              <FeedTab id={id} navigate={navigate} />
            </QueryBoundary>
          )}
          {tab === 'Events' && (
            <QueryBoundary key={`events-${id}`}>
              <EventsTab id={id} canHost={joined && community.eventsEnabled} navigate={navigate} />
            </QueryBoundary>
          )}
          {tab === 'About' && <AboutTab community={community} isAdmin={isAdmin} navigate={navigate} />}
        </Flex>
      </Flex>

      <ReasonSheet
        open={leaveOpen}
        onClose={() => setLeaveOpen(false)}
        title="Leave Community"
        placeholder="Select a reason"
        reasons={LEAVE_REASONS}
        submitLabel="Leave"
        color="red"
        onSubmit={handleLeave}
      />
      <ReasonSheet
        open={reportOpen}
        onClose={() => setReportOpen(false)}
        title="Report an Issue"
        placeholder="Select an issue"
        reasons={REPORT_REASONS}
        submitLabel="Report"
        color="red"
        onSubmit={handleReport}
      />
    </>
  )
}

export default function CommunityDetailScreen() {
  const { id } = useParams()
  const navigate = useNavigate()
  return (
    <PhoneShell>
      <QueryBoundary
        key={id}
        fallback={(err, retry) => (
          <Flex direction="column" align="center" justify="center" style={{ flex: 1 }} gap="3">
            <Text color="gray">{err?.message || 'Community not found.'}</Text>
            <Button onClick={() => navigate('/community')}>Back to Communities</Button>
            <Button variant="soft" onClick={retry}>Retry</Button>
          </Flex>
        )}
      >
        <CommunityView id={id} />
      </QueryBoundary>
    </PhoneShell>
  )
}
