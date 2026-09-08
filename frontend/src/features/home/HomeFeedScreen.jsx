import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Flex, Text, Button, IconButton, Heading, VisuallyHidden } from '@radix-ui/themes'
import { MagnifyingGlassIcon, BellIcon, PersonIcon, PlusIcon, EnvelopeClosedIcon } from '@radix-ui/react-icons'
import { FileEdit, Briefcase, PenSquare, Mic, CalendarPlus, Rocket } from 'lucide-react'
import PhoneShell from '../../components/PhoneShell.jsx'
import BottomNav from '../../components/BottomNav.jsx'
import BottomSheet from '../../components/BottomSheet.jsx'
import FeedFilterBar from '../../components/FeedFilterBar.jsx'
import PostCard from '../../components/PostCard.jsx'
import { SELF_PROFILE } from '../../data/profileData.js'

const ADD_NEW_OPTIONS = [
  { key: 'post', label: 'New Post', icon: FileEdit, path: '/posts/new', color: 'var(--accent-9)', variant: 'solid' },
  { key: 'work', label: 'Add Work', icon: Briefcase, path: '/work/new' },
  { key: 'blog', label: 'Write a Blog', icon: PenSquare, path: '/write-a-blog' },
  { key: 'podcast', label: 'Add Podcast', icon: Mic, path: '/add-podcast' },
  { key: 'event', label: 'Host Event', icon: CalendarPlus, path: '/host-event' },
  { key: 'product', label: 'Launch Product', icon: Rocket, path: '/launch-product' },
]

export default function HomeFeedScreen({ profile, posts, setPosts }) {
  const navigate = useNavigate()
  const [filter, setFilter] = useState(null)
  const [addNewOpen, setAddNewOpen] = useState(false)

  const avatarBg = profile?.avatar?.type === 'preset' ? profile.avatar.color : 'var(--accent-9)'
  const avatarImg = profile?.avatar?.type === 'upload' ? profile.avatar.src : null

  const displayName = profile?.firstName
    ? `${profile.firstName} ${SELF_PROFILE.name.split(' ').slice(1).join(' ')}`.trim()
    : SELF_PROFILE.name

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

  const handleDelete = (postId) => {
    setPosts((prev) => prev.filter((p) => p.id !== postId))
  }

  return (
    <PhoneShell footer={<BottomNav />}>
      {/* The Figma design has no literal "Home" title on this feed — the
          avatar + greeting stand in for it visually — but the page still
          needs a real level-one heading for assistive tech, so it's here
          without being shown. */}
      <VisuallyHidden>
        <Heading>Home</Heading>
      </VisuallyHidden>
      <Flex direction="column" px="5" pt="1" style={{ flex: 1 }}>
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
              <MagnifyingGlassIcon width="18" height="18" />
            </IconButton>
            <IconButton variant="ghost" color="gray" size="2" aria-label="Messages" onClick={() => navigate('/messages')}>
              <EnvelopeClosedIcon width="18" height="18" />
            </IconButton>
            <IconButton variant="ghost" color="gray" size="2" aria-label="Notifications" onClick={() => navigate('/notifications')}>
              <BellIcon width="18" height="18" />
            </IconButton>
          </Flex>
        </Flex>

        <Flex align="center" justify="between" mb="1">
          <FeedFilterBar active={filter} setActive={setFilter} />
          <Button size="2" mb="3" onClick={() => setAddNewOpen(true)}>
            <PlusIcon /> Add New
          </Button>
        </Flex>

        <Flex direction="column">
          {posts.map((post) => (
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
          <Flex justify="center" py="4">
            <Text size="1" color="gray">You&apos;re all caught up ✨</Text>
          </Flex>
        </Flex>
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
