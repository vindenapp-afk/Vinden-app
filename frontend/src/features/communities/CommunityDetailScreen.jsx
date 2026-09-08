import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Flex, Text, Heading, Box, IconButton, Button, DropdownMenu, Badge } from '@radix-ui/themes'
import { ArrowLeftIcon, PersonIcon, DotsHorizontalIcon, CalendarIcon, PlusIcon } from '@radix-ui/react-icons'
import { Flag, LogOut, Crown, Shield, ShieldCheck, ArrowUpDown } from 'lucide-react'
import PhoneShell from '../../components/PhoneShell.jsx'
import PostCard from '../../components/PostCard.jsx'
import EventCard from '../../components/EventCard.jsx'
import WorkPostCard from '../../components/WorkPostCard.jsx'
import ReasonSheet from '../../components/ReasonSheet.jsx'
import BottomSheet from '../../components/BottomSheet.jsx'
import { COMMUNITY_GUIDELINES_INTRO, COMMUNITY_GUIDELINES } from '../../data/mockData.js'
import { getPostById } from '../../data/feedData.js'
import { getEventById } from '../../data/eventsData.js'
import { SELF_PROFILE } from '../../data/profileData.js'
import { getReportedContent } from '../../data/communityAdminData.js'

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

function MemberStack({ members = [] }) {
  return (
    <Flex align="center">
      {members.slice(0, 4).map((m, i) => (
        <Flex
          key={m.id}
          align="center"
          justify="center"
          style={{
            width: 26,
            height: 26,
            borderRadius: '50%',
            background: m.avatarColor,
            border: '2px solid var(--color-surface)',
            marginLeft: i === 0 ? 0 : -8,
          }}
        >
          <PersonIcon width="12" height="12" style={{ color: 'white' }} />
        </Flex>
      ))}
    </Flex>
  )
}

function FeedTab({ community, posts, setPosts, displayName, navigate }) {
  const seeded = (community.postIds || []).map((id) => posts.find((p) => p.id === id) || getPostById(id)).filter(Boolean)
  // Posts made via the composer's "Post to Communities" picker carry a real
  // communityIds list, so they show up here dynamically alongside whatever
  // Figma's own worked example seeded via the static postIds above.
  const crossPosted = (posts || []).filter(
    (p) => (p.communityIds || []).includes(community.id) && !seeded.some((s) => s.id === p.id)
  )
  const items = [...crossPosted, ...seeded]

  const handleReact = (postId, key) => {
    setPosts((prev) =>
      prev.map((p) => {
        if (p.id !== postId) return p
        const hadReaction = Boolean(p.reaction)
        const hasReaction = Boolean(key)
        const delta = hasReaction && !hadReaction ? 1 : !hasReaction && hadReaction ? -1 : 0
        return { ...p, reaction: key, likes: Math.max(0, p.likes + delta) }
      })
    )
  }
  const handleDelete = (postId) => setPosts((prev) => prev.filter((p) => p.id !== postId))

  if (items.length === 0) {
    return (
      <Flex direction="column" align="center" justify="center" py="8" gap="2">
        <Text size="2" color="gray" align="center">No posts yet in this community.</Text>
      </Flex>
    )
  }

  return (
    <Flex direction="column" pt="2" pb="4">
      {items.map((post) => (
        <PostCard
          key={post.id}
          post={post}
          isOwn={post.name === displayName}
          onOpen={(id) => navigate(`/posts/${id}`)}
          onOpenComments={(id) => navigate(`/posts/${id}/comments`)}
          onReact={handleReact}
          onDelete={handleDelete}
        />
      ))}
    </Flex>
  )
}

function EventsTab({ community, navigate }) {
  const items = (community.eventIds || []).map(getEventById).filter(Boolean)

  if (items.length === 0) {
    return (
      <Flex direction="column" align="center" justify="center" py="8" gap="2">
        <CalendarIcon width="28" height="28" style={{ color: 'var(--gray-7)' }} />
        <Text size="2" color="gray" align="center">No events yet from this community.</Text>
      </Flex>
    )
  }

  return (
    <Flex direction="column" gap="3" pt="2" pb="4">
      {items.map((event) => (
        <EventCard key={event.id} event={event} variant="full" onOpen={() => navigate(`/events/${event.id}`)} />
      ))}
    </Flex>
  )
}

function SharedWorkTab({ community, workPosts, navigate }) {
  const [sort, setSort] = useState('vouched') // vouched | recent
  const items = (workPosts || []).filter((p) => (p.communities || []).some((c) => c.name === community.name))
  const sorted = [...items].sort((a, b) => (sort === 'vouched' ? b.vouches - a.vouches : 0))

  if (items.length === 0) {
    return (
      <Flex direction="column" align="center" justify="center" py="8" gap="2">
        <Text size="2" color="gray" align="center">No shared work yet in this community.</Text>
      </Flex>
    )
  }

  return (
    <Flex direction="column" gap="3" pt="2" pb="4">
      <Flex align="center" justify="end">
        <Flex
          align="center"
          gap="1"
          className="tap-target"
          onClick={() => setSort((s) => (s === 'vouched' ? 'recent' : 'vouched'))}
        >
          <ArrowUpDown size={13} color="var(--gray-10)" />
          <Text size="1" color="gray">{sort === 'vouched' ? 'Most Vouched' : 'Most Recent'}</Text>
        </Flex>
      </Flex>
      {sorted.map((post) => (
        <WorkPostCard key={post.id} post={post} onOpen={() => navigate(`/work/${post.id}`)} />
      ))}
    </Flex>
  )
}

const WHO_CAN_POST_LABEL = {
  everyone: 'Everyone can post',
  approved: 'Approved members can post',
  admins: 'Only admins can post',
}

function AboutTab({ community, isAdmin, navigate }) {
  return (
    <Flex direction="column" gap="5" pt="2" pb="4">
      <Box>
        <Heading size="3" mb="2">About</Heading>
        <Text size="2" color="gray">{community.description}</Text>
      </Box>

      <Flex direction="column" gap="2">
        <Flex align="center" justify="between">
          <Text size="2" color="gray">Created</Text>
          <Text size="2" weight="medium">{community.createdDate}</Text>
        </Flex>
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
            <Crown size={16} style={{ color: 'var(--accent-9)' }} />
            <Text size="2" weight="bold">You created this community</Text>
          </Flex>
          <Text size="1" color="gray" style={{ display: 'block', marginBottom: 10 }}>
            Open the Moderator Panel to manage reports, roles, and see community analytics.
          </Text>
          <Button size="2" variant="soft" onClick={() => navigate(`/community/${community.id}/moderator`)}>
            <ShieldCheck size={14} /> Moderator Panel
          </Button>
        </Box>
      )}

      <Box>
        <Heading size="3" mb="2">Members</Heading>
        <Flex direction="column">
          {(community.membersList || []).map((m) => (
            <Flex key={m.id} align="center" justify="between" py="2">
              <Flex align="center" gap="3">
                <Flex align="center" justify="center" style={{ width: 32, height: 32, borderRadius: '50%', background: m.avatarColor, flexShrink: 0 }}>
                  <PersonIcon width="14" height="14" style={{ color: 'white' }} />
                </Flex>
                <Text size="2" weight="medium">{m.name}</Text>
              </Flex>
              {m.role !== 'Member' && (
                <Badge color={m.role === 'Admin' ? 'amber' : 'gray'} variant="soft" radius="full">
                  {m.role === 'Admin' && <Shield size={12} />} {m.role}
                </Badge>
              )}
            </Flex>
          ))}
        </Flex>
      </Box>

      <Box>
        <Heading size="3" mb="2">Community Guidelines</Heading>
        <Text size="2" color="gray">{COMMUNITY_GUIDELINES_INTRO}</Text>
        <Flex direction="column" gap="2" mt="3">
          {COMMUNITY_GUIDELINES.map((g) => (
            <Flex key={g} gap="2" align="start">
              <Text size="2" color="gray">•</Text>
              <Text size="2" color="gray">{g}</Text>
            </Flex>
          ))}
        </Flex>
      </Box>
    </Flex>
  )
}

export default function CommunityDetailScreen({ profile, setProfile, communities, posts, setPosts, workPosts }) {
  const navigate = useNavigate()
  const { id } = useParams()
  const community = communities.find((c) => c.id === id)
  const [tab, setTab] = useState('Feed')
  const [leaveOpen, setLeaveOpen] = useState(false)
  const [reportOpen, setReportOpen] = useState(false)
  const [reportedNote, setReportedNote] = useState(false)
  const [joinToast, setJoinToast] = useState(false)
  const [quickActionsOpen, setQuickActionsOpen] = useState(false)

  const displayName = profile?.firstName
    ? `${profile.firstName} ${SELF_PROFILE.name.split(' ').slice(1).join(' ')}`.trim()
    : SELF_PROFILE.name

  if (!community) {
    return (
      <PhoneShell>
        <Flex direction="column" align="center" justify="center" style={{ flex: 1 }} gap="3">
          <Text color="gray">Community not found.</Text>
          <Button onClick={() => navigate('/community')}>Back to Communities</Button>
        </Flex>
      </PhoneShell>
    )
  }

  const joinedIds = profile?.communities || []
  const joined = joinedIds.includes(community.id)
  const isAdmin = community.creatorId === 'me'

  const toggleJoin = () => {
    const wasJoined = joined
    const next = joined ? joinedIds.filter((c) => c !== community.id) : [...joinedIds, community.id]
    setProfile((p) => ({ ...p, communities: next }))
    if (!wasJoined) {
      setJoinToast(true)
      setTimeout(() => setJoinToast(false), 4000)
    }
  }

  const handleLeave = () => {
    toggleJoin()
    setLeaveOpen(false)
    navigate('/community')
  }

  const handleReport = () => {
    setReportOpen(false)
    setReportedNote(true)
    setTimeout(() => setReportedNote(false), 3000)
  }

  const reported = isAdmin ? getReportedContent(community, posts) : null

  return (
    <PhoneShell>
      <Flex direction="column" pb="6">
        <Flex align="center" justify="between" px="5" py="3" flexShrink="0">
          <IconButton variant="ghost" color="gray" onClick={() => navigate(-1)} aria-label="Back">
            <ArrowLeftIcon width="20" height="20" />
          </IconButton>
          <Text size="3" weight="medium" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 180 }}>
            {community.name}
          </Text>
          <Flex align="center" gap="1">
            {isAdmin && (
              <IconButton
                variant="solid"
                radius="full"
                size="2"
                onClick={() => setQuickActionsOpen(true)}
                aria-label="Quick actions"
              >
                <PlusIcon width="16" height="16" />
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

          {joinToast && (
            <Box style={{ background: 'var(--gray-12)', color: 'white', borderRadius: 'var(--radius-4)', padding: '12px 16px' }}>
              <Text size="2" style={{ color: 'white' }}>
                Welcome to {community.name}! Works shared here now appear in your feed.
              </Text>
            </Box>
          )}

          <Heading size="5">{community.name}</Heading>
          <Text size="2" color="gray">{community.description}</Text>

          <Flex align="center" gap="3" className="tap-target" onClick={() => navigate(`/community/${community.id}/members`)}>
            <MemberStack members={community.membersList} />
            <Text size="2" color="gray">{community.memberCountLabel}</Text>
            <Text size="1" color="gray">· {community.postsCountLabel}</Text>
          </Flex>

          <Button
            size="3"
            variant={joined ? 'soft' : 'solid'}
            color={joined ? 'gray' : community.color}
            onClick={joined ? (isAdmin ? undefined : () => setLeaveOpen(true)) : toggleJoin}
          >
            {joined ? (isAdmin ? 'Joined · Admin' : 'Joined') : 'Join Community'}
          </Button>

          <Flex align="center" gap="5" pt="1" style={{ borderBottom: '1px solid var(--gray-4)', overflowX: 'auto' }} className="no-scrollbar">
            {['Feed', 'Shared Work', 'Events', 'About'].map((t) => (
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

          {tab === 'Feed' && <FeedTab community={community} posts={posts} setPosts={setPosts} displayName={displayName} navigate={navigate} />}
          {tab === 'Shared Work' && <SharedWorkTab community={community} workPosts={workPosts} navigate={navigate} />}
          {tab === 'Events' && <EventsTab community={community} navigate={navigate} />}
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

      {isAdmin && (
        <BottomSheet open={quickActionsOpen} onClose={() => setQuickActionsOpen(false)}>
          <Text size="5" weight="bold" style={{ display: 'block', marginBottom: 16 }}>Quick actions</Text>
          <Flex direction="column" gap="2" mb="4">
            <Button size="3" onClick={() => { setQuickActionsOpen(false); navigate('/posts/new') }}>
              Create Post as Community
            </Button>
            <Button size="3" variant="soft" onClick={() => { setQuickActionsOpen(false); navigate('/host-event') }}>
              Host Event
            </Button>
          </Flex>
          <Flex
            align="center"
            justify="between"
            py="2"
            className="tap-target"
            onClick={() => { setQuickActionsOpen(false); navigate(`/community/${community.id}/moderator`) }}
          >
            <Text size="2" color="gray">Reported Posts ({reported?.reportedPosts.length || 0})</Text>
            <Text size="2" color="accent">View All</Text>
          </Flex>
          <Flex
            align="center"
            justify="between"
            py="2"
            className="tap-target"
            onClick={() => { setQuickActionsOpen(false); navigate(`/community/${community.id}/moderator`) }}
          >
            <Text size="2" color="gray">Reported Comments ({reported?.reportedComments.length || 0})</Text>
            <Text size="2" color="accent">View All</Text>
          </Flex>
        </BottomSheet>
      )}
    </PhoneShell>
  )
}
