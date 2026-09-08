import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Flex, Text, Heading, Box, IconButton, Button, DropdownMenu, Badge } from '@radix-ui/themes'
import { ArrowLeftIcon, GearIcon, Pencil1Icon, DotsHorizontalIcon, PlusIcon, ChevronDownIcon, ChevronRightIcon, PersonIcon, LinkedInLogoIcon, TwitterLogoIcon, InstagramLogoIcon } from '@radix-ui/react-icons'
import { Crown, Shield, BadgeCheck, MessageCircle, Share2, Link as LinkIcon, VolumeX, Flag, UserMinus, UserPlus, ShieldCheck, BarChart3 } from 'lucide-react'
import PhoneShell from '../../components/PhoneShell.jsx'
import Chip from '../../components/Chip.jsx'
import PostCard from '../../components/PostCard.jsx'
import WorkPostCard from '../../components/WorkPostCard.jsx'
import VouchersModal from '../../components/VouchersModal.jsx'
import { getProfileById, SELF_PROFILE } from '../../data/profileData.js'
import { getPostById } from '../../data/feedData.js'
import { getWorkPostById, aggregateSkillVouches, getDemonstratedSkills } from '../../data/workData.js'
import { getConversationById } from '../../data/messagesData.js'

const BADGE_ICON = {
  crown: <Crown size={15} style={{ color: '#D97706' }} fill="#FBBF24" />,
  shield: <Shield size={15} style={{ color: '#6366F1' }} fill="#A5B4FC" />,
  verified: <BadgeCheck size={15} style={{ color: '#3B82F6' }} fill="#3B82F6" strokeWidth={2} color="white" />,
}

function BadgeRow({ badges }) {
  if (!badges?.length) return null
  return (
    <Flex align="center" gap="1">
      {badges.map((b) => (
        <Box key={b}>{BADGE_ICON[b]}</Box>
      ))}
    </Flex>
  )
}

function ConnectionAvatars({ colors }) {
  return (
    <Flex align="center">
      {colors.map((c, i) => (
        <Flex
          key={i}
          align="center"
          justify="center"
          style={{ width: 22, height: 22, borderRadius: '50%', background: c, border: '2px solid var(--color-surface)', marginLeft: i === 0 ? 0 : -8 }}
        >
          <PersonIcon width="10" height="10" style={{ color: 'white' }} />
        </Flex>
      ))}
    </Flex>
  )
}

function OptionsMenu({ profile, connected, onToggleConnect, onMessage }) {
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger>
        <IconButton variant="ghost" color="gray" aria-label="More">
          <DotsHorizontalIcon width="20" height="20" />
        </IconButton>
      </DropdownMenu.Trigger>
      <DropdownMenu.Content align="end">
        <DropdownMenu.Item onClick={onMessage}>
          <MessageCircle size={14} /> Message
        </DropdownMenu.Item>
        {profile.relationship === 'connection' || connected ? (
          <DropdownMenu.Item color="red" onClick={onToggleConnect}>
            <UserMinus size={14} /> Disconnect
          </DropdownMenu.Item>
        ) : (
          <DropdownMenu.Item onClick={onToggleConnect}>
            <UserPlus size={14} /> Connect
          </DropdownMenu.Item>
        )}
        <DropdownMenu.Item>
          <Share2 size={14} /> Share Profile
        </DropdownMenu.Item>
        <DropdownMenu.Item>
          <LinkIcon size={14} /> Copy Link
        </DropdownMenu.Item>
        <DropdownMenu.Separator />
        <DropdownMenu.Item color="red">
          <VolumeX size={14} /> Mute
        </DropdownMenu.Item>
        <DropdownMenu.Item color="red">
          <Flag size={14} /> Report
        </DropdownMenu.Item>
      </DropdownMenu.Content>
    </DropdownMenu.Root>
  )
}

function ExpandableText({ text, lines = 3 }) {
  const [expanded, setExpanded] = useState(false)
  return (
    <Box>
      <Text size="2" color="gray" style={{ display: expanded ? 'inline' : '-webkit-box', WebkitLineClamp: expanded ? 'unset' : lines, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
        {text}
      </Text>
      {!expanded && (
        <Flex align="center" gap="1" mt="1" className="tap-target" onClick={() => setExpanded(true)}>
          <Text size="2" weight="medium">Read more</Text>
          <ChevronDownIcon />
        </Flex>
      )}
    </Box>
  )
}

function AboutTab({ profile }) {
  return (
    <Flex direction="column" gap="5" pt="4">
      <Flex direction="column" gap="2">
        <Heading size="4">About Me</Heading>
        <ExpandableText text={profile.aboutMe} />
      </Flex>

      <Flex direction="column" gap="3">
        <Heading size="4">Experience</Heading>
        {profile.experience.map((e, i) => (
          <Flex key={i} gap="3">
            <Box style={{ width: 36, height: 36, borderRadius: 'var(--radius-3)', background: e.color, flexShrink: 0 }} />
            <Box>
              <Text size="2" weight="bold" style={{ display: 'block' }}>{e.role}</Text>
              <Text size="2" color="gray" style={{ display: 'block' }}>{e.company} · {e.type}</Text>
              <Text size="1" color="gray" style={{ display: 'block' }}>{e.duration}</Text>
              <Text size="1" color="gray">{e.location}</Text>
            </Box>
          </Flex>
        ))}
      </Flex>

      <Flex direction="column" gap="3">
        <Heading size="4">Education</Heading>
        {profile.education.map((e, i) => (
          <Flex key={i} gap="3">
            <Box style={{ width: 36, height: 36, borderRadius: 'var(--radius-3)', background: 'var(--gray-4)', flexShrink: 0 }} />
            <Box>
              <Text size="2" weight="bold" style={{ display: 'block' }}>{e.school}</Text>
              <Text size="2" color="gray" style={{ display: 'block' }}>{e.degree}</Text>
              <Text size="1" color="gray" style={{ display: 'block' }}>{e.duration}</Text>
              <Text size="2" color="gray" style={{ display: 'block', marginTop: 2 }}>{e.description}</Text>
            </Box>
          </Flex>
        ))}
      </Flex>

      <Flex direction="column" gap="3">
        <Heading size="4">Skills</Heading>
        <Flex gap="2" wrap="wrap">
          {profile.skills.map((s) => (
            <Chip key={s} label={s} selected={false} />
          ))}
        </Flex>
      </Flex>

      <Flex direction="column" gap="3" pb="4">
        <Heading size="4">Social Links</Heading>
        <Flex direction="column" gap="2">
          {profile.socialLinks?.linkedin && (
            <Flex align="center" gap="2">
              <LinkedInLogoIcon width="18" height="18" style={{ color: 'var(--gray-11)' }} />
              <Text size="2" style={{ color: 'var(--accent-9)' }}>{profile.socialLinks.linkedin}</Text>
            </Flex>
          )}
          {profile.socialLinks?.x && (
            <Flex align="center" gap="2">
              <TwitterLogoIcon width="18" height="18" style={{ color: 'var(--gray-11)' }} />
              <Text size="2" style={{ color: 'var(--accent-9)' }}>{profile.socialLinks.x}</Text>
            </Flex>
          )}
          {profile.socialLinks?.instagram && (
            <Flex align="center" gap="2">
              <InstagramLogoIcon width="18" height="18" style={{ color: 'var(--gray-11)' }} />
              <Text size="2" style={{ color: 'var(--accent-9)' }}>{profile.socialLinks.instagram}</Text>
            </Flex>
          )}
        </Flex>
      </Flex>
    </Flex>
  )
}

function ReputationSection({ posts, navigate }) {
  const [vouchersFor, setVouchersFor] = useState(null)
  const peerVerified = aggregateSkillVouches(posts)
  const demonstrated = getDemonstratedSkills(posts, peerVerified)

  if (posts.length === 0) return null

  return (
    <Box mb="2">
      <Flex align="center" gap="2" mb="3">
        <ShieldCheck size={16} color="var(--gray-11)" />
        <Heading size="4">Skills — peer verified</Heading>
      </Flex>
      {peerVerified.length === 0 ? (
        <Text size="2" color="gray" style={{ display: 'block', marginBottom: 4 }}>
          No peer vouches yet — share your work to start collecting them.
        </Text>
      ) : (
        <Flex direction="column" gap="3" mb="2">
          {peerVerified.map((v) => (
            <Box key={v.skill} className="tap-target" onClick={() => setVouchersFor(v)}>
              <Flex align="center" justify="between" mb="1">
                <Text size="2" weight="bold">{v.skill}</Text>
                <Flex align="center" gap="2">
                  <Text size="1" color="gray">Vouched by {v.vouchedBy}</Text>
                  {v.seniorCount > 0 && (
                    <Badge color="amber" variant="soft" radius="full">{v.seniorCount} senior</Badge>
                  )}
                  <ChevronRightIcon style={{ color: 'var(--gray-8)' }} />
                </Flex>
              </Flex>
              <Box style={{ height: 6, borderRadius: 999, background: 'var(--gray-4)', overflow: 'hidden' }}>
                <Box style={{ height: '100%', width: `${v.progress * 100}%`, background: 'var(--accent-9)' }} />
              </Box>
            </Box>
          ))}
        </Flex>
      )}
      <Text size="1" color="gray" style={{ display: 'block', marginBottom: 16 }}>
        Tap a skill to see who vouched. Only peer-vouched skills appear here.
      </Text>

      {demonstrated.length > 0 && (
        <Box mb="2">
          <Text size="2" weight="bold" color="gray" style={{ display: 'block', marginBottom: 8 }}>
            Demonstrated skills · verified work, no vouches yet
          </Text>
          <Flex gap="2" wrap="wrap">
            {demonstrated.map((s) => (
              <Chip key={s} label={s} selected={false} />
            ))}
          </Flex>
        </Box>
      )}

      <Button size="2" variant="soft" mt="3" onClick={() => navigate('/work/analytics')}>
        <BarChart3 size={15} /> Analytics
      </Button>

      <VouchersModal open={!!vouchersFor} onClose={() => setVouchersFor(null)} skill={vouchersFor} />
    </Box>
  )
}

function WorkTab({ profile, isSelf, navigate, workPosts }) {
  const posts = (profile.workPostIds || [])
    .map((id) => (workPosts || []).find((p) => p.id === id) || getWorkPostById(id))
    .filter(Boolean)
    .concat(isSelf ? (workPosts || []).filter((p) => p.authorId === 'me' && !profile.workPostIds.includes(p.id)) : [])
  return (
    <Flex direction="column" gap="3" pt="4" pb="4">
      <Flex align="center" justify="between">
        <Heading size="5">Works</Heading>
        {isSelf && (
          <Button size="2" variant="soft" onClick={() => navigate('/work/new')}>
            <PlusIcon /> Add Work
          </Button>
        )}
      </Flex>
      {isSelf && <ReputationSection posts={posts} navigate={navigate} />}
      {posts.length === 0 ? (
        <Flex direction="column" align="center" justify="center" gap="3" py="8">
          <Text size="3" weight="bold">No Work Created Yet</Text>
          {isSelf ? (
            <>
              <Text size="2" color="gray" align="center">Add your first project to get started.</Text>
              <Button size="2" onClick={() => navigate('/work/new')}>
                <PlusIcon /> New Work
              </Button>
            </>
          ) : (
            <Text size="2" color="gray" align="center">This person hasn&apos;t shared any work yet.</Text>
          )}
        </Flex>
      ) : (
        <Flex direction="column" gap="4">
          {posts.map((post) => (
            <WorkPostCard key={post.id} post={post} onOpen={() => navigate(`/work/${post.id}`)} />
          ))}
        </Flex>
      )}
    </Flex>
  )
}

function PostsTab({ profile, isSelf, navigate }) {
  const posts = (profile.postIds || []).map(getPostById).filter(Boolean)
  return (
    <Flex direction="column" gap="4" pt="4" pb="4">
      {profile.highlights?.length > 0 && (
        <Flex direction="column" gap="3">
          <Flex align="center" justify="between">
            <Heading size="5">Highlights</Heading>
            <Text size="2" color="accent">View All</Text>
          </Flex>
          <Flex gap="3" style={{ overflowX: 'auto' }}>
            {profile.highlights.map((h) => (
              <Box key={h.id} style={{ width: 140, height: 170, borderRadius: 'var(--radius-3)', background: h.image, flexShrink: 0 }} />
            ))}
          </Flex>
        </Flex>
      )}

      <Flex direction="column" gap="1">
        <Flex align="center" justify="between">
          <Heading size="5">Posts</Heading>
          {isSelf && (
            <Button size="2" variant="soft" onClick={() => navigate('/posts/new')}>
              <PlusIcon /> New Post
            </Button>
          )}
        </Flex>
        {posts.length === 0 ? (
          <Flex direction="column" align="center" justify="center" gap="3" py="8">
            <Text size="3" weight="bold">No Posts Yet</Text>
            {isSelf ? (
              <>
                <Text size="2" color="gray" align="center">Share your first post and start the conversation.</Text>
                <Button size="2" onClick={() => navigate('/posts/new')}>
                  <PlusIcon /> New Post
                </Button>
              </>
            ) : (
              <Text size="2" color="gray" align="center">This person hasn&apos;t posted anything yet.</Text>
            )}
          </Flex>
        ) : (
          <Flex direction="column">
            {posts.map((post) => (
              <PostCard key={post.id} post={post} onOpen={(id) => navigate(`/posts/${id}`)} />
            ))}
          </Flex>
        )}
      </Flex>
    </Flex>
  )
}

function CommunityActivityPreview({ preview }) {
  return (
    <Box style={{ border: '1px solid var(--gray-5)', borderRadius: 'var(--radius-4)', padding: 16 }}>
      <Text size="4" weight="bold" style={{ display: 'block', marginBottom: 6 }}>{preview.name}</Text>
      <Text size="2" color="gray" style={{ display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden', marginBottom: 8 }}>
        {preview.description}
      </Text>
      <Text size="1" color="gray">{preview.members}</Text>
    </Box>
  )
}

function ActivitiesTab({ profile, navigate }) {
  return (
    <Flex direction="column" pt="2" pb="4">
      {profile.activities.map((a) => (
        <Box key={a.id} py="3" style={{ borderBottom: '1px solid var(--gray-4)' }}>
          <Text size="2">{a.text}</Text>
          <Text size="1" color="gray" style={{ display: 'block', marginTop: 2, marginBottom: 10 }}>{a.time}</Text>
          {a.preview?.type === 'post' && getPostById(a.preview.postId) && (
            <PostCard post={getPostById(a.preview.postId)} onOpen={(id) => navigate(`/posts/${id}`)} />
          )}
          {a.preview?.type === 'community' && <CommunityActivityPreview preview={a.preview} />}
        </Box>
      ))}
    </Flex>
  )
}

export default function ProfileScreen({ profile: appProfile, workPosts, profileExperience, profileEducation, profileSkills }) {
  const navigate = useNavigate()
  const { id } = useParams()
  const isSelf = !id || id === 'me'
  const baseData = getProfileById(id)
  const data = isSelf && baseData
    ? {
        ...baseData,
        experience: profileExperience || baseData.experience,
        education: profileEducation || baseData.education,
        skills: profileSkills || baseData.skills,
        aboutMe: appProfile?.aboutMe ?? baseData.aboutMe,
        location: appProfile?.location ?? baseData.location,
        socialLinks: appProfile?.socialLinks ?? baseData.socialLinks,
      }
    : baseData
  const [connected, setConnected] = useState(data?.relationship === 'connection')
  const [activeTab, setActiveTab] = useState(isSelf ? 'Activities' : 'About')

  if (!data) {
    return (
      <PhoneShell>
        <Flex direction="column" align="center" justify="center" style={{ flex: 1 }} gap="3">
          <Text color="gray">Profile not found.</Text>
          <Button onClick={() => navigate('/home')}>Back to Home</Button>
        </Flex>
      </PhoneShell>
    )
  }

  const displayName = isSelf ? appProfile?.firstName ? `${appProfile.firstName} ${SELF_PROFILE.name.split(' ').slice(1).join(' ')}`.trim() : data.name : data.name
  const tabs = isSelf ? ['Activities', 'About', 'Work', 'Posts'] : ['About', 'Work', 'Posts']

  const handleMessage = () => {
    const convo = getConversationById(data.id)
    navigate(convo ? `/messages/${convo.id}` : '/messages')
  }

  return (
    <PhoneShell>
      <Flex direction="column" pb="6">
        <Flex align="center" justify="between" px="5" py="3" flexShrink="0">
          <IconButton variant="ghost" color="gray" onClick={() => navigate(-1)} aria-label="Back">
            <ArrowLeftIcon width="20" height="20" />
          </IconButton>
          <Text size="3" weight="medium" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {data.handle}
          </Text>
          {isSelf ? (
            <IconButton variant="ghost" color="gray" onClick={() => navigate('/settings')} aria-label="Settings">
              <GearIcon width="20" height="20" />
            </IconButton>
          ) : (
            <OptionsMenu profile={data} connected={connected} onToggleConnect={() => setConnected((c) => !c)} onMessage={handleMessage} />
          )}
        </Flex>

        <Box style={{ position: 'relative' }}>
          <Box style={{ height: 130, background: data.cover }} />
          {isSelf && (
            <IconButton
              variant="solid"
              color="gray"
              radius="full"
              size="2"
              style={{ position: 'absolute', top: 12, right: 16, background: 'rgba(255,255,255,0.85)' }}
              aria-label="Edit cover"
            >
              <Pencil1Icon style={{ color: 'var(--gray-12)' }} />
            </IconButton>
          )}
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
              background: data.avatarColor,
              border: '4px solid var(--color-surface)',
            }}
          >
            <PersonIcon width="32" height="32" style={{ color: 'white' }} />
          </Flex>
        </Box>

        <Flex direction="column" px="5" pt="7" gap="3">
          <Flex align="start" justify="between">
            <Box>
              <Flex align="center" gap="2">
                <Heading size="5">{displayName}</Heading>
                <BadgeRow badges={data.badges} />
              </Flex>
              <Text size="2" color="gray" style={{ display: 'block' }}>{data.roleLine}</Text>
              <Text size="1" color="gray">{data.location}</Text>
            </Box>
            {isSelf && (
              <IconButton variant="soft" radius="full" onClick={() => navigate('/profile/edit')} aria-label="Edit profile">
                <Pencil1Icon />
              </IconButton>
            )}
          </Flex>

          <Flex align="center" gap="2">
            <ConnectionAvatars colors={data.connectionAvatars} />
            <Text size="2" weight="medium">{data.connectionsCount} Connections</Text>
          </Flex>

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

          {activeTab === 'Activities' && <ActivitiesTab profile={data} navigate={navigate} />}
          {activeTab === 'About' && <AboutTab profile={data} />}
          {activeTab === 'Work' && <WorkTab profile={data} isSelf={isSelf} navigate={navigate} workPosts={workPosts} />}
          {activeTab === 'Posts' && <PostsTab profile={data} isSelf={isSelf} navigate={navigate} />}
        </Flex>
      </Flex>
    </PhoneShell>
  )
}
