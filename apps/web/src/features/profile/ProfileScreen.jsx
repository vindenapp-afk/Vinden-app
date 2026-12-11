import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Flex, Text, Heading, Box, IconButton, Button, DropdownMenu } from '@radix-ui/themes'
import {
  ArrowLeftIcon,
  GearIcon,
  Pencil1Icon,
  DotsHorizontalIcon,
  ChevronDownIcon,
  LinkedInLogoIcon,
  TwitterLogoIcon,
  InstagramLogoIcon,
  GitHubLogoIcon,
} from '@radix-ui/react-icons'
import { BadgeCheck, Share2, Link as LinkIcon, Ban } from 'lucide-react'
import PhoneShell from '../../components/PhoneShell.jsx'
import Chip from '../../components/Chip.jsx'
import PostCard from '../../components/PostCard.jsx'
import QueryBoundary from '../../components/QueryBoundary.jsx'
import { useAuth } from '../../state/AuthProvider.jsx'
import { useToast } from '../../state/ToastProvider.jsx'
import { useProfile, useProfilePosts, useTimeline } from '../../services/profile.hooks.js'
import { fullName, dateRange, activitySentence, entityRoute, EMPLOYMENT_LABELS } from '../../services/profile.js'
import { useBlockActions } from '../../services/settings.hooks.js'
import { avatarColorFor, timeAgo } from '../../services/feed.js'
import TabBar from '../../components/TabBar.jsx'
import Avatar from '../../components/Avatar.jsx'
import { goBack } from '../../utils/goBack.js'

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

function ProfileView({ username }) {
  const navigate = useNavigate()
  const toast = useToast()
  const { user: me } = useAuth()
  const { data } = useProfile(username)
  const user = data.user
  const isSelf = user.id === me?.id || user.username === me?.username
  const blockActions = useBlockActions(username)
  const [activeTab, setActiveTab] = useState('About')

  const tabs = ['About', 'Work', 'Activities']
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
      <Box style={{ position: 'relative' }}>
        <Box
          style={{
            height: 96,
            background: user.coverImageUrl
              ? `center/cover url(${user.coverImageUrl})`
              : 'linear-gradient(100deg, #dbe5f5 0%, #eef2f7 60%, #f5f7fa 100%)',
            borderBottom: '1px solid var(--line)',
          }}
        />
        <IconButton
          variant="soft"
          color="gray"
          size="1"
          onClick={() => goBack(navigate)}
          aria-label="Back"
          className="mobile-only"
          style={{ position: 'absolute', top: 10, left: 10, background: 'rgba(255,255,255,.85)' }}
        >
          <ArrowLeftIcon />
        </IconButton>
        <div style={{ position: 'absolute', left: 20, bottom: -36, borderRadius: '50%', border: '3px solid var(--surface)', background: 'var(--surface)', display: 'flex' }}>
          <Avatar user={user} size={80} />
        </div>
      </Box>

      <Flex direction="column" px="5" pt="2" gap="3">
        <Flex align="center" justify="end" gap="2" style={{ minHeight: 34 }}>
          {isSelf ? (
            <>
              <Button size="1" variant="soft" color="gray" onClick={() => navigate('/settings')}>
                <GearIcon /> Settings
              </Button>
              <Button size="1" variant="outline" color="gray" onClick={() => navigate('/profile/edit')}>
                <Pencil1Icon /> Edit profile
              </Button>
            </>
          ) : (
            <>
              {data.isBlocked && (
                <Button size="2" variant="soft" color="gray" disabled={blockActions.unblock.isPending} onClick={() => blockActions.unblock.mutate(user.id)}>
                  Unblock
                </Button>
              )}
              <DropdownMenu.Root>
                <DropdownMenu.Trigger>
                  <IconButton variant="outline" color="gray" aria-label="More">
                    <DotsHorizontalIcon />
                  </IconButton>
                </DropdownMenu.Trigger>
                <DropdownMenu.Content align="end" size="1">
                  <DropdownMenu.Item onClick={() => { void copyProfileLink() }}>
                    <LinkIcon size={14} /> Copy link
                  </DropdownMenu.Item>
                  <DropdownMenu.Item onClick={() => { void shareProfile() }}>
                    <Share2 size={14} /> Share profile
                  </DropdownMenu.Item>
                  {!data.isBlocked && (
                    <>
                      <DropdownMenu.Separator />
                      <DropdownMenu.Item
                        color="red"
                        disabled={blockActions.block.isPending}
                        onClick={() => blockActions.block.mutate(user.id, { onSuccess: () => toast(`${name} is blocked`) })}
                      >
                        <Ban size={14} /> Block
                      </DropdownMenu.Item>
                    </>
                  )}
                </DropdownMenu.Content>
              </DropdownMenu.Root>
            </>
          )}
        </Flex>

        <Box style={{ minWidth: 0 }}>
          <Flex align="center" gap="2">
            <Heading as="h1" size="6" style={{ letterSpacing: '-0.02em' }}>{name}</Heading>
            {user.isVerified && <BadgeCheck size={18} color="var(--accent)" aria-label="Verified" />}
          </Flex>
          {user.headline && <Text as="p" size="2" style={{ margin: '2px 0 0', color: 'var(--ink-2)' }}>{user.headline}</Text>}
          <Flex align="center" gap="2" mt="1" wrap="wrap" style={{ fontSize: 12.5, color: 'var(--ink-3)' }}>
            {user.username && <span>@{user.username}</span>}
            {user.location && <><span aria-hidden="true">·</span><span>{user.location}</span></>}
          </Flex>
        </Box>

        <TabBar tabs={tabs} value={activeTab} onChange={setActiveTab} />

        {activeTab === 'About' && <AboutTab user={user} />}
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
          <Button onClick={() => navigate('/work')}>Back to Work</Button>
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
            <Button onClick={() => navigate('/work')}>Back to Work</Button>
            <Button variant="soft" onClick={retry}>Retry</Button>
          </Flex>
        )}
      >
        <ProfileView username={username} />
      </QueryBoundary>
    </PhoneShell>
  )
}
