import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Flex, Text, Heading, Box, IconButton, Button, DropdownMenu } from '@radix-ui/themes'
import {
  ArrowLeftIcon,
  GearIcon,
  Pencil1Icon,
  DotsHorizontalIcon,
  ChevronDownIcon,
  PersonIcon,
  LinkedInLogoIcon,
  TwitterLogoIcon,
  InstagramLogoIcon,
  GitHubLogoIcon,
} from '@radix-ui/react-icons'
import { BadgeCheck, MessageCircle, Share2, Link as LinkIcon, UserMinus, UserPlus, Clock } from 'lucide-react'
import PhoneShell from '../../components/PhoneShell.jsx'
import Chip from '../../components/Chip.jsx'
import PostCard from '../../components/PostCard.jsx'
import QueryBoundary from '../../components/QueryBoundary.jsx'
import { useAuth } from '../../state/AuthProvider.jsx'
import { useToast } from '../../state/ToastProvider.jsx'
import { useProfile, useProfilePosts, useTimeline } from '../../services/profile.hooks.js'
import { fullName, compactCount, dateRange, activitySentence, entityRoute, EMPLOYMENT_LABELS } from '../../services/profile.js'
import { useConnectionActions } from '../../services/connections.hooks.js'
import { avatarColorFor, timeAgo } from '../../services/feed.js'

const SOCIAL_ICON = {
  linkedin: LinkedInLogoIcon,
  x: TwitterLogoIcon,
  twitter: TwitterLogoIcon,
  instagram: InstagramLogoIcon,
  github: GitHubLogoIcon,
}

function ExpandableText({ text, lines = 4 }) {
  const [expanded, setExpanded] = useState(false)
  if (!text) return null
  return (
    <Box>
      <Text
        size="2"
        color="gray"
        style={{
          display: expanded ? 'inline' : '-webkit-box',
          WebkitLineClamp: expanded ? 'unset' : lines,
          WebkitBoxOrient: 'vertical',
          overflow: 'hidden',
        }}
      >
        {text}
      </Text>
      {!expanded && text.length > 180 && (
        <button type="button" className="tap-target" onClick={() => setExpanded(true)} style={{ display: 'inline-flex', alignItems: 'center', gap: 4, marginTop: 4, padding: 0, border: 0, background: 'none', color: 'inherit', cursor: 'pointer' }}>
          <Text size="2" weight="medium">Read more</Text>
          <ChevronDownIcon />
        </button>
      )}
    </Box>
  )
}

function AboutTab({ user }) {
  const exp = user.experiences ?? []
  const edu = user.educations ?? []
  const skills = (user.skills ?? []).map((s) => (typeof s === 'string' ? s : s.skill)).filter(Boolean)
  const links = user.socialLinks ?? []

  return (
    <Flex direction="column" gap="5" pt="4" pb="4">
      {user.aboutMe && (
        <Flex direction="column" gap="2">
          <Heading as="h2" size="4">About Me</Heading>
          <ExpandableText text={user.aboutMe} />
        </Flex>
      )}

      <Flex direction="column" gap="3">
        <Heading as="h2" size="4">Experience</Heading>
        {exp.length === 0 && <Text size="2" color="gray">Nothing added yet.</Text>}
        {exp.map((e) => (
          <Flex key={e.id} gap="3">
            <Box style={{ width: 36, height: 36, borderRadius: 'var(--radius-3)', background: avatarColorFor(e.id), flexShrink: 0 }} />
            <Box>
              <Text size="2" weight="bold" style={{ display: 'block' }}>{e.jobTitle}</Text>
              <Text size="2" color="gray" style={{ display: 'block' }}>
                {[e.company, EMPLOYMENT_LABELS[e.employmentType]].filter(Boolean).join(' · ')}
              </Text>
              <Text size="1" color="gray" style={{ display: 'block' }}>
                {dateRange(e.startDate, e.endDate, e.isCurrent)}
              </Text>
              {e.location && <Text size="1" color="gray">{e.location}</Text>}
              {e.description && <Text size="2" color="gray" style={{ display: 'block', marginTop: 2 }}>{e.description}</Text>}
            </Box>
          </Flex>
        ))}
      </Flex>

      <Flex direction="column" gap="3">
        <Heading as="h2" size="4">Education</Heading>
        {edu.length === 0 && <Text size="2" color="gray">Nothing added yet.</Text>}
        {edu.map((e) => (
          <Flex key={e.id} gap="3">
            <Box style={{ width: 36, height: 36, borderRadius: 'var(--radius-3)', background: 'var(--gray-4)', flexShrink: 0 }} />
            <Box>
              <Text size="2" weight="bold" style={{ display: 'block' }}>{e.institution}</Text>
              <Text size="2" color="gray" style={{ display: 'block' }}>
                {[e.degree, e.course].filter(Boolean).join(' · ')}
              </Text>
              <Text size="1" color="gray">{dateRange(e.startDate, e.endDate, e.isCurrent)}</Text>
              {e.description && <Text size="2" color="gray" style={{ display: 'block', marginTop: 2 }}>{e.description}</Text>}
            </Box>
          </Flex>
        ))}
      </Flex>

      <Flex direction="column" gap="3">
        <Heading as="h2" size="4">Skills</Heading>
        {skills.length === 0 ? (
          <Text size="2" color="gray">Nothing added yet.</Text>
        ) : (
          <Flex gap="2" wrap="wrap">
            {skills.map((s) => <Chip key={s} label={s} selected={false} />)}
          </Flex>
        )}
      </Flex>

      {links.length > 0 && (
        <Flex direction="column" gap="3">
          <Heading as="h2" size="4">Social Links</Heading>
          <Flex direction="column" gap="2">
            {links.map((l) => {
              const Icon = SOCIAL_ICON[String(l.platform).toLowerCase()] ?? LinkIcon
              return (
                <Flex key={l.platform} align="center" gap="2" asChild>
                  <a href={l.url.startsWith('http') ? l.url : `https://${l.url}`} target="_blank" rel="noreferrer">
                    <Icon width="18" height="18" style={{ color: 'var(--gray-11)' }} />
                    <Text size="2" style={{ color: 'var(--accent-9)' }}>{l.url}</Text>
                  </a>
                </Flex>
              )
            })}
          </Flex>
        </Flex>
      )}
    </Flex>
  )
}

function PostsTab({ username, isSelf }) {
  const navigate = useNavigate()
  const { data } = useProfilePosts(username)

  return (
    <Flex direction="column" gap="1" pt="4" pb="4">
      <Flex align="center" justify="between" mb="2">
        <Heading size="5">Posts</Heading>
        {isSelf && (
          <Button size="2" variant="soft" onClick={() => navigate('/posts/new')}>New Post</Button>
        )}
      </Flex>
      {data.isEmpty ? (
        <Flex direction="column" align="center" gap="2" py="8">
          <Text size="3" weight="bold">No Posts Yet</Text>
          <Text size="2" color="gray">
            {isSelf ? 'Share your first post and start the conversation.' : "This person hasn't posted anything yet."}
          </Text>
        </Flex>
      ) : (
        <Flex direction="column">
          {data.cards.map((post) => (
            <PostCard
              key={post.id}
              post={post}
              onOpen={(id) => navigate(`/posts/${id}`)}
              onOpenComments={(id) => navigate(`/posts/${id}/comments`)}
            />
          ))}
        </Flex>
      )}
    </Flex>
  )
}

function WorkTab({ username, isSelf }) {
  const navigate = useNavigate()
  const { data } = useProfilePosts(username)
  const works = data.cards.filter((c) => c.postType === 'work')

  return (
    <Flex direction="column" gap="1" pt="4" pb="4">
      <Flex align="center" justify="between" mb="2">
        <Heading size="5">Work</Heading>
        {isSelf && (
          <Button size="2" variant="soft" onClick={() => navigate('/work/new')}>Add Work</Button>
        )}
      </Flex>
      {works.length === 0 ? (
        <Flex direction="column" align="center" gap="2" py="8">
          <Text size="3" weight="bold">No Work Yet</Text>
          <Text size="2" color="gray">
            {isSelf ? 'Publish a portfolio piece — it gets Vinden-verified.' : "This person hasn't shared any work yet."}
          </Text>
        </Flex>
      ) : (
        <Flex direction="column">
          {works.map((w) => (
            <PostCard
              key={w.id}
              post={w}
              onOpen={(id) => navigate(`/work/${id}`)}
              onOpenComments={(id) => navigate(`/posts/${id}/comments`)}
            />
          ))}
        </Flex>
      )}
    </Flex>
  )
}

function ActivitiesTab({ username, isSelf }) {
  const navigate = useNavigate()
  const { data } = useTimeline(username)
  const who = isSelf ? 'You' : 'They'

  if (data.activities.length === 0) {
    return (
      <Flex justify="center" py="8">
        <Text size="2" color="gray">No activity yet.</Text>
      </Flex>
    )
  }

  return (
    <Flex direction="column" pt="2" pb="4">
      {data.activities.map((a) => {
        const route = entityRoute(a.entityType, a.entityId)
        return (
          <Box
            key={a.id}
            py="3"
            style={{ borderBottom: '1px solid var(--gray-4)', cursor: route ? 'pointer' : 'default' }}
            onClick={() => route && navigate(route)}
          >
            <Text size="2">{activitySentence(a, who)}</Text>
            <Text size="1" color="gray" style={{ display: 'block', marginTop: 2 }}>{timeAgo(a.createdAt)}</Text>
          </Box>
        )
      })}
    </Flex>
  )
}

function ConnectButton({ username, connectionState, targetUserId }) {
  const actions = useConnectionActions(username)
  if (connectionState === 'accepted') {
    return (
      <Button size="2" variant="soft" color="gray" disabled>
        <UserMinus size={14} /> Connected
      </Button>
    )
  }
  if (connectionState === 'pending') {
    return (
      <Button size="2" variant="soft" color="gray" disabled>
        <Clock size={14} /> Request pending
      </Button>
    )
  }
  return (
    <Button
      size="2"
      disabled={actions.connect.isPending || !targetUserId}
      onClick={() => actions.connect.mutate(targetUserId)}
    >
      <UserPlus size={14} /> Connect
    </Button>
  )
}

function ProfileView({ username }) {
  const navigate = useNavigate()
  const toast = useToast()
  const { user: me } = useAuth()
  const { data } = useProfile(username)
  const user = data.user
  const connectionState = data.connectionState // 'self' | 'none' | 'pending' | 'accepted' | 'blocked'
  const isSelf = connectionState === 'self' || user.username === me?.username
  const [activeTab, setActiveTab] = useState('About')

  const tabs = ['About', 'Posts', 'Work', 'Activities']
  const name = fullName(user)
  const profileUrl = new URL(`/profile/${encodeURIComponent(username)}`, window.location.origin).href

  const copyProfileLink = async () => {
    try {
      await navigator.clipboard.writeText(profileUrl)
      toast('Profile link copied')
    } catch {
      toast('Could not copy the profile link. Try sharing from your browser.', { tone: 'error' })
    }
  }

  const shareProfile = async () => {
    if (!navigator.share) {
      await copyProfileLink()
      return
    }
    try {
      await navigator.share({ title: `${name} on Vinden`, url: profileUrl })
    } catch (error) {
      if (error?.name !== 'AbortError') {
        toast('Could not share this profile. Try copying the link.', { tone: 'error' })
      }
    }
  }

  return (
    <Flex direction="column" pb="6">
      <Flex align="center" justify="between" px="5" py="3" flexShrink="0">
        <IconButton variant="ghost" color="gray" onClick={() => navigate(-1)} aria-label="Back">
          <ArrowLeftIcon width="20" height="20" />
        </IconButton>
        <Text size="3" weight="medium" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {user.username ? `@${user.username}` : name}
        </Text>
        {isSelf ? (
          <IconButton variant="ghost" color="gray" onClick={() => navigate('/settings')} aria-label="Settings">
            <GearIcon width="20" height="20" />
          </IconButton>
        ) : (
          <DropdownMenu.Root>
            <DropdownMenu.Trigger>
              <IconButton variant="ghost" color="gray" aria-label="More">
                <DotsHorizontalIcon width="20" height="20" />
              </IconButton>
            </DropdownMenu.Trigger>
            <DropdownMenu.Content align="end">
              <DropdownMenu.Item onClick={() => navigate('/messages')}>
                <MessageCircle size={14} /> Message
              </DropdownMenu.Item>
              <DropdownMenu.Item onClick={() => { void copyProfileLink() }}>
                <LinkIcon size={14} /> Copy Link
              </DropdownMenu.Item>
              <DropdownMenu.Item onClick={() => { void shareProfile() }}>
                <Share2 size={14} /> Share Profile
              </DropdownMenu.Item>
            </DropdownMenu.Content>
          </DropdownMenu.Root>
        )}
      </Flex>

      <Box style={{ position: 'relative' }}>
        <Box
          style={{
            height: 130,
            background: user.coverImageUrl
              ? `center/cover url(${user.coverImageUrl})`
              : 'linear-gradient(135deg,#BE185D,#4338CA 45%,#1D4ED8)',
          }}
        />
        <Flex
          align="center"
          justify="center"
          style={{
            position: 'absolute',
            left: 20,
            bottom: -32,
            width: 76,
            height: 76,
            borderRadius: '50%',
            background: user.avatarUrl ? `center/cover url(${user.avatarUrl})` : avatarColorFor(user.id),
            border: '4px solid var(--color-surface)',
          }}
        >
          {!user.avatarUrl && <PersonIcon width="32" height="32" style={{ color: 'white' }} />}
        </Flex>
      </Box>

      <Flex direction="column" px="5" pt="7" gap="3">
        <Flex align="start" justify="between">
          <Box style={{ minWidth: 0 }}>
            <Flex align="center" gap="2">
              <Heading size="5">{name}</Heading>
              {user.isVerified && <BadgeCheck size={16} color="#3B82F6" fill="#3B82F6" strokeWidth={2} />}
            </Flex>
            {user.headline && <Text size="2" color="gray" style={{ display: 'block' }}>{user.headline}</Text>}
            {user.location && <Text size="1" color="gray">{user.location}</Text>}
          </Box>
          {isSelf ? (
            <IconButton variant="soft" radius="full" onClick={() => navigate('/profile/edit')} aria-label="Edit profile">
              <Pencil1Icon />
            </IconButton>
          ) : (
            <ConnectButton username={username} connectionState={connectionState} targetUserId={user.id} />
          )}
        </Flex>

        <Text
          size="2"
          weight="medium"
          className={isSelf ? 'tap-target' : undefined}
          onClick={() => isSelf && navigate('/connections')}
          style={isSelf ? { color: 'var(--accent-11)' } : undefined}
        >
          {compactCount(user.connectionCount)} Connections
        </Text>

        <Flex align="center" gap="5" pt="1" style={{ borderBottom: '1px solid var(--gray-4)' }}>
          {tabs.map((t) => (
            <Text
              key={t}
              size="2"
              weight="bold"
              className="tap-target"
              onClick={() => setActiveTab(t)}
              style={{
                color: activeTab === t ? 'var(--accent-9)' : 'var(--gray-11)',
                paddingBottom: 8,
                borderBottom: activeTab === t ? '2px solid var(--accent-9)' : '2px solid transparent',
              }}
            >
              {t}
            </Text>
          ))}
        </Flex>

        {activeTab === 'About' && <AboutTab user={user} />}
        {activeTab === 'Posts' && (
          <QueryBoundary key={`posts-${username}`}>
            <PostsTab username={username} isSelf={isSelf} />
          </QueryBoundary>
        )}
        {activeTab === 'Work' && (
          <QueryBoundary key={`work-${username}`}>
            <WorkTab username={username} isSelf={isSelf} />
          </QueryBoundary>
        )}
        {activeTab === 'Activities' && (
          <QueryBoundary key={`acts-${username}`}>
            <ActivitiesTab username={username} isSelf={isSelf} />
          </QueryBoundary>
        )}
      </Flex>
    </Flex>
  )
}

export default function ProfileScreen() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { user } = useAuth()
  const username = id && id !== 'me' ? id : user?.username

  if (!username) {
    return (
      <PhoneShell>
        <Flex direction="column" align="center" justify="center" style={{ flex: 1 }} gap="3" px="6">
          <Text size="3" weight="bold">Finish setting up your profile</Text>
          <Text size="2" color="gray" align="center">
            You don&apos;t have a username yet. Complete onboarding to get one.
          </Text>
          <Button onClick={() => navigate('/home')}>Back to Home</Button>
        </Flex>
      </PhoneShell>
    )
  }

  return (
    <PhoneShell>
      <QueryBoundary
        key={username}
        fallback={(err, retry) => (
          <Flex direction="column" align="center" justify="center" style={{ flex: 1 }} gap="3">
            <Text color="gray">{err?.message || 'Profile not found.'}</Text>
            <Button onClick={() => navigate('/home')}>Back to Home</Button>
            <Button variant="soft" onClick={retry}>Retry</Button>
          </Flex>
        )}
      >
        <ProfileView username={username} />
      </QueryBoundary>
    </PhoneShell>
  )
}
