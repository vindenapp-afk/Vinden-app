import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Flex, Text, Heading, IconButton, Button, Box, VisuallyHidden } from '@radix-ui/themes'
import { MagnifyingGlassIcon, BookmarkIcon, PlusIcon, MagicWandIcon } from '@radix-ui/react-icons'
import PhoneShell from '../../components/PhoneShell.jsx'
import BottomNav from '../../components/BottomNav.jsx'
import WorkPostCard from '../../components/WorkPostCard.jsx'
import Chip from '../../components/Chip.jsx'
import VouchSheet from '../../components/VouchSheet.jsx'
import RateLimitToast from '../../components/RateLimitToast.jsx'
import { WORK_FEED_FILTERS, VOUCH_RATE_LIMIT_THRESHOLD } from '../../data/workData.js'
import { SELF_PROFILE } from '../../data/profileData.js'

// Discover — AI Layer's cold-start copy: shown whenever a personalized
// filter (Following / My Communities / Recommended) has nothing to show yet,
// same idea as Figma's "let's find work that matches your skills" empty
// state for a feed that hasn't learned anything about you.
const COLD_START_COPY = {
  Following: {
    title: "You're not following anyone yet",
    body: 'Follow people whose work you like from their profile or a post, and it’ll show up here.',
  },
  'My Communities': {
    title: 'No community work yet',
    body: 'Join a community to see work shared by its members here.',
    actionLabel: 'Browse Communities',
    actionPath: '/community',
  },
  Recommended: {
    title: "Let's find work that matches your skills",
    body: 'Add your own work or a job preference and Hatch will start recommending posts that match what you do.',
    actionLabel: 'Add Work',
    actionPath: '/work/new',
  },
}

export default function WorkScreen({ workPosts, setWorkPosts, profile, communities, followedWorkAuthors, vouchSessionCount, setVouchSessionCount }) {
  const navigate = useNavigate()
  const [tab, setTab] = useState('discover') // discover | my-work | saved
  const [filter, setFilter] = useState('All')
  const [vouchingPost, setVouchingPost] = useState(null)
  const [showRateLimitToast, setShowRateLimitToast] = useState(false)

  const myWorkPosts = (workPosts || []).filter((p) => SELF_PROFILE.workPostIds.includes(p.id) || p.authorId === 'me')

  const joinedCommunityNames = useMemo(() => {
    const joinedIds = profile?.communities || []
    return new Set((communities || []).filter((c) => joinedIds.includes(c.id)).map((c) => c.name))
  }, [profile?.communities, communities])

  // "Recommended" has no real ML behind it — it recommends other people's
  // work sharing a tag with work the signed-in user has already published.
  // With nothing published yet, there's no signal, so it falls through to
  // the cold-start state below instead of guessing.
  const mySkillTags = useMemo(() => new Set(myWorkPosts.flatMap((p) => p.tags || [])), [myWorkPosts])

  const discoverPosts = useMemo(() => {
    const all = workPosts || []
    if (filter === 'Following') {
      return all.filter((p) => (followedWorkAuthors || []).includes(p.author.name))
    }
    if (filter === 'My Communities') {
      return all.filter((p) => p.communities?.some((c) => joinedCommunityNames.has(c.name)))
    }
    if (filter === 'Recommended') {
      return all.filter((p) => !myWorkPosts.includes(p) && p.tags?.some((t) => mySkillTags.has(t)))
    }
    return all
  }, [workPosts, filter, followedWorkAuthors, joinedCommunityNames, mySkillTags, myWorkPosts])

  const handleVouchSubmit = ({ skills, note }) => {
    const post = vouchingPost
    if (!post) return
    setWorkPosts((posts) =>
      posts.map((p) => {
        if (p.id !== post.id) return p
        const skillVouches = [...p.skillVouches]
        skills.forEach((skill) => {
          const idx = skillVouches.findIndex((v) => v.skill === skill)
          if (idx >= 0) {
            skillVouches[idx] = { ...skillVouches[idx], vouchedBy: skillVouches[idx].vouchedBy + 1 }
          } else {
            skillVouches.push({ skill, vouchedBy: 1, progress: 0.2 })
          }
        })
        const commentsList = note
          ? [{ id: `vouch-${Date.now()}`, name: 'You', time: 'now', text: `Vouched for ${skills.join(', ')} — ${note}`, likes: 0, replies: [] }, ...p.commentsList]
          : p.commentsList
        return { ...p, vouches: p.vouches + 1, skillVouches, commentsList }
      })
    )
    const nextCount = (vouchSessionCount || 0) + 1
    setVouchSessionCount?.(nextCount)
    if (nextCount >= VOUCH_RATE_LIMIT_THRESHOLD) {
      setShowRateLimitToast(true)
      setTimeout(() => setShowRateLimitToast(false), 5000)
    }
  }

  const TABS = [
    { id: 'discover', label: 'Discover' },
    { id: 'my-work', label: 'My Work' },
    { id: 'saved', label: 'Saved' },
  ]

  const coldStart = COLD_START_COPY[filter]

  return (
    <PhoneShell
      footer={
        <Box style={{ position: 'relative' }}>
          <Button
            size="3"
            radius="full"
            style={{ position: 'absolute', right: 20, bottom: 76, boxShadow: 'var(--shadow-4)' }}
            onClick={() => navigate('/work/new')}
          >
            <PlusIcon /> Add Work
          </Button>
          <BottomNav />
        </Box>
      }
    >
      <VisuallyHidden>
        <Heading>Work</Heading>
      </VisuallyHidden>
      <Flex direction="column" pt="1" gap="4">
        <Flex align="center" justify="between" px="5">
          <Flex align="center" gap="4">
            {TABS.map((t) => (
              <Flex
                key={t.id}
                align="center"
                gap="1"
                pb="2"
                className="tap-target"
                onClick={() => setTab(t.id)}
                style={{ borderBottom: tab === t.id ? '2px solid var(--accent-9)' : '2px solid transparent' }}
              >
                {t.id === 'saved' && (
                  <BookmarkIcon width="14" height="14" style={{ color: tab === t.id ? 'var(--accent-9)' : 'var(--gray-11)' }} />
                )}
                <Text size="3" weight="bold" style={{ color: tab === t.id ? 'var(--accent-9)' : 'var(--gray-11)' }}>
                  {t.label}
                </Text>
              </Flex>
            ))}
          </Flex>
          <IconButton variant="ghost" color="gray" aria-label="Search">
            <MagnifyingGlassIcon width="18" height="18" />
          </IconButton>
        </Flex>

        {tab === 'discover' && (
          <Flex gap="2" px="5" style={{ overflowX: 'auto' }} className="no-scrollbar">
            {WORK_FEED_FILTERS.map((f) => (
              <Chip key={f} label={f} selected={filter === f} onClick={() => setFilter(f)} />
            ))}
          </Flex>
        )}

        {showRateLimitToast && (
          <Box px="5">
            <RateLimitToast show={showRateLimitToast} />
          </Box>
        )}

        {tab === 'discover' && (
          discoverPosts.length === 0 && coldStart ? (
            <Flex direction="column" align="center" justify="center" gap="3" py="8" px="6">
              <Flex align="center" justify="center" style={{ width: 64, height: 64, borderRadius: '50%', background: 'var(--accent-3)' }}>
                <MagicWandIcon width="26" height="26" style={{ color: 'var(--accent-9)' }} />
              </Flex>
              <Heading size="4" align="center">
                {coldStart.title}
              </Heading>
              <Text size="2" color="gray" align="center">
                {coldStart.body}
              </Text>
              {coldStart.actionLabel && (
                <Button size="2" onClick={() => navigate(coldStart.actionPath)}>
                  {coldStart.actionLabel}
                </Button>
              )}
            </Flex>
          ) : (
            <Flex direction="column" gap="4" px="5" pb="8">
              {discoverPosts.map((post) => (
                <WorkPostCard
                  key={post.id}
                  post={post}
                  onOpen={() => navigate(`/work/${post.id}`)}
                  onVouch={() => setVouchingPost(post)}
                />
              ))}
            </Flex>
          )
        )}

        {tab === 'my-work' && (
          myWorkPosts.length === 0 ? (
            <Flex direction="column" align="center" justify="center" gap="3" py="8" px="5">
              <Text size="2" color="gray" align="center">
                Nothing shared yet. Add your first project to start collecting vouches.
              </Text>
              <Button size="2" onClick={() => navigate('/work/new')}>
                <PlusIcon /> Add Work
              </Button>
            </Flex>
          ) : (
            <Flex direction="column" gap="4" px="5" pb="8">
              {myWorkPosts.map((post) => (
                <WorkPostCard key={post.id} post={post} onOpen={() => navigate(`/work/${post.id}`)} onVouch={() => setVouchingPost(post)} />
              ))}
            </Flex>
          )
        )}

        {tab === 'saved' && (
          <Flex direction="column" align="center" justify="center" gap="2" py="8" px="5">
            <Text size="2" color="gray" align="center">
              Work you save will show up here.
            </Text>
          </Flex>
        )}
      </Flex>

      <VouchSheet open={!!vouchingPost} onClose={() => setVouchingPost(null)} post={vouchingPost} onSubmit={handleVouchSubmit} />
    </PhoneShell>
  )
}
