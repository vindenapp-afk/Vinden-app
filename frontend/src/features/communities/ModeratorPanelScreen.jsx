import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Flex, Text, Heading, Box, IconButton, Button, Badge, Switch, TextField } from '@radix-ui/themes'
import { ArrowLeftIcon, PersonIcon } from '@radix-ui/react-icons'
import { Users, ThumbsUp, Trophy, TrendingUp, Calendar } from 'lucide-react'
import PhoneShell from '../../components/PhoneShell.jsx'
import BottomSheet from '../../components/BottomSheet.jsx'
import { getReportedContent, getCommunityAnalytics } from '../../data/communityAdminData.js'

function StatCard({ label, value, sublabel }) {
  return (
    <Box style={{ flex: 1, border: '1px solid var(--gray-5)', borderRadius: 'var(--radius-4)', padding: 12 }}>
      <Text size="1" weight="bold" color="gray" style={{ display: 'block', letterSpacing: 0.3, marginBottom: 4 }}>
        {label.toUpperCase()}
      </Text>
      <Text size="5" weight="bold" style={{ display: 'block' }}>{value}</Text>
      {sublabel && <Text size="1" color="gray">{sublabel}</Text>}
    </Box>
  )
}

function Sparkline({ values, color = 'var(--accent-9)' }) {
  const max = Math.max(...values, 1)
  return (
    <Flex align="end" gap="2" style={{ height: 70 }}>
      {values.map((v, i) => (
        <Box key={i} style={{ flex: 1, height: `${(v / max) * 100}%`, minHeight: 4, borderRadius: 3, background: color }} />
      ))}
    </Flex>
  )
}

function ModeratorTab({ community, posts, setPosts, navigate }) {
  const [hiddenComments, setHiddenComments] = useState([])
  const [hiddenUsers, setHiddenUsers] = useState([])
  const [autoAdd, setAutoAdd] = useState(false)
  const [inviteOpen, setInviteOpen] = useState(false)
  const [inviteValue, setInviteValue] = useState('')
  const [inviteSent, setInviteSent] = useState(false)

  const { reportedPosts, reportedComments, flaggedUsers } = getReportedContent(community, posts)
  const visibleComments = reportedComments.filter((c) => !hiddenComments.includes(c.id))
  const visibleUsers = flaggedUsers.filter((u) => !hiddenUsers.includes(u.id))

  const removePost = (postId) => setPosts((prev) => prev.filter((p) => p.id !== postId))

  const sendInvite = () => {
    setInviteSent(true)
    setInviteValue('')
    setTimeout(() => {
      setInviteSent(false)
      setInviteOpen(false)
    }, 1500)
  }

  return (
    <Flex direction="column" gap="5" px="5" pt="4" pb="6">
      <Box>
        <Flex align="center" justify="between" mb="2">
          <Heading size="3">Reported Posts ({reportedPosts.length})</Heading>
        </Flex>
        {reportedPosts.length === 0 ? (
          <Text size="2" color="gray">Nothing reported right now.</Text>
        ) : (
          <Flex direction="column" gap="3">
            {reportedPosts.map(({ id, post, reportCount }) => (
              <Box key={id} style={{ border: '1px solid var(--gray-5)', borderRadius: 'var(--radius-4)', padding: 12 }}>
                <Flex align="center" gap="2" mb="1">
                  <Text size="2" weight="bold">{post.name}</Text>
                  <Badge color="red" variant="soft" radius="full">{reportCount} reports</Badge>
                </Flex>
                <Text size="2" color="gray" style={{ display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden', marginBottom: 8 }}>
                  {post.text}
                </Text>
                <Button size="1" color="red" variant="soft" onClick={() => removePost(post.id)}>Remove Post</Button>
              </Box>
            ))}
          </Flex>
        )}
      </Box>

      <Box>
        <Heading size="3" mb="2">Reported Comments ({visibleComments.length})</Heading>
        {visibleComments.length === 0 ? (
          <Text size="2" color="gray">Nothing reported right now.</Text>
        ) : (
          <Flex direction="column" gap="3">
            {visibleComments.map((c) => (
              <Box key={c.id} style={{ border: '1px solid var(--gray-5)', borderRadius: 'var(--radius-4)', padding: 12 }}>
                <Flex align="center" gap="2" mb="1">
                  <Box style={{ width: 24, height: 24, borderRadius: '50%', background: c.avatarColor, flexShrink: 0 }} />
                  <Text size="2" weight="bold">{c.name}</Text>
                  <Text size="1" color="gray">{c.time}</Text>
                  <Badge color="red" variant="soft" radius="full">{c.reportCount} reports</Badge>
                </Flex>
                <Text size="2" color="gray" style={{ display: 'block', marginBottom: 8 }}>{c.text}</Text>
                <Button size="1" color="red" variant="soft" onClick={() => setHiddenComments((h) => [...h, c.id])}>
                  Remove Comment
                </Button>
              </Box>
            ))}
          </Flex>
        )}
      </Box>

      <Box>
        <Heading size="3" mb="2">Flagged Users ({visibleUsers.length})</Heading>
        {visibleUsers.length === 0 ? (
          <Text size="2" color="gray">No flagged users right now.</Text>
        ) : (
          <Flex direction="column" gap="3">
            {visibleUsers.map((u) => (
              <Flex key={u.id} align="center" justify="between" style={{ border: '1px solid var(--gray-5)', borderRadius: 'var(--radius-4)', padding: 12 }}>
                <Flex align="center" gap="3">
                  <Box style={{ width: 32, height: 32, borderRadius: '50%', background: u.avatarColor, flexShrink: 0 }} />
                  <Box>
                    <Text size="2" weight="bold" style={{ display: 'block' }}>{u.name}</Text>
                    <Badge color="red" variant="soft" radius="full">{u.reportCount} reports</Badge>
                  </Box>
                </Flex>
                <Button size="1" color="red" variant="soft" onClick={() => setHiddenUsers((h) => [...h, u.id])}>
                  Remove User
                </Button>
              </Flex>
            ))}
          </Flex>
        )}
      </Box>

      <Flex align="center" justify="between" style={{ border: '1px solid var(--gray-5)', borderRadius: 'var(--radius-4)', padding: 14 }}>
        <Box style={{ paddingRight: 12 }}>
          <Text size="2" weight="bold" style={{ display: 'block' }}>Auto-Add Moderators</Text>
          <Text size="1" color="gray">Automatically promote highly active members to Moderator.</Text>
        </Box>
        <Switch checked={autoAdd} onCheckedChange={setAutoAdd} aria-label="Auto-Add Moderators" />
      </Flex>

      <Box>
        <Flex align="center" justify="between" mb="2">
          <Heading size="3">Roles</Heading>
          <Text size="2" color="accent" className="tap-target" onClick={() => navigate(`/community/${community.id}/roles`)}>
            View All
          </Text>
        </Flex>
        <Flex direction="column">
          {(community.membersList || []).slice(0, 4).map((m) => (
            <Flex key={m.id} align="center" justify="between" py="2">
              <Flex align="center" gap="3">
                <Box style={{ width: 30, height: 30, borderRadius: '50%', background: m.avatarColor, flexShrink: 0 }} />
                <Text size="2" weight="medium">{m.name}</Text>
              </Flex>
              <Badge color={m.role === 'Admin' ? 'amber' : m.role === 'Moderator' ? 'orange' : m.role === 'Analyst' ? 'blue' : 'gray'} variant="soft" radius="full">
                {m.role || 'Member'}
              </Badge>
            </Flex>
          ))}
        </Flex>
      </Box>

      <Box>
        <Flex align="center" justify="between" mb="2">
          <Heading size="3">Members ({(community.membersList || []).length})</Heading>
          <Button size="1" variant="soft" onClick={() => setInviteOpen(true)}>+ Invite</Button>
        </Flex>
        <Flex direction="column">
          {(community.membersList || []).slice(0, 3).map((m) => (
            <Flex key={m.id} align="center" gap="3" py="2">
              <Box style={{ width: 30, height: 30, borderRadius: '50%', background: m.avatarColor, flexShrink: 0 }} />
              <Text size="2" weight="medium">{m.name}</Text>
            </Flex>
          ))}
          <Text size="2" color="accent" className="tap-target" onClick={() => navigate(`/community/${community.id}/members`)}>
            View All
          </Text>
        </Flex>
      </Box>

      <BottomSheet open={inviteOpen} onClose={() => setInviteOpen(false)}>
        <Text size="5" weight="bold" style={{ display: 'block', marginBottom: 4 }}>Invite to {community.name}</Text>
        <Text size="2" color="gray" style={{ display: 'block', marginBottom: 16 }}>Send a direct invitation to join this community.</Text>
        {inviteSent ? (
          <Text size="2" color="green">Invitation sent!</Text>
        ) : (
          <>
            <Box mb="3">
              <TextField.Root size="3" placeholder="Email or username" value={inviteValue} onChange={(e) => setInviteValue(e.target.value)} />
            </Box>
            <Button size="3" style={{ width: '100%' }} disabled={!inviteValue.trim()} onClick={sendInvite}>
              Send Invite
            </Button>
          </>
        )}
      </BottomSheet>
    </Flex>
  )
}

function AnalystTab({ community, posts }) {
  const a = getCommunityAnalytics(community, posts)
  return (
    <Flex direction="column" gap="5" px="5" pt="4" pb="6">
      <Box>
        <Heading size="3" mb="3">Member Analytics</Heading>
        <Flex gap="3" mb="3">
          <StatCard label="Total Members" value={a.memberAnalytics.totalMembers.toLocaleString()} />
          <StatCard label="New Members" value={`+${a.memberAnalytics.newMembers}`} />
        </Flex>
        <Flex gap="3">
          <StatCard label="Active Members" value={a.memberAnalytics.activeMembers.toLocaleString()} />
          <StatCard label="Churn Rate" value={`${a.memberAnalytics.churnRate}%`} />
        </Flex>
      </Box>

      <Box>
        <Flex align="center" gap="2" mb="3">
          <Users size={14} color="var(--gray-11)" />
          <Heading size="3">Member Growth</Heading>
        </Flex>
        <Sparkline values={a.growthSeries} />
      </Box>

      <Box>
        <Heading size="3" mb="3">Engagement Analytics</Heading>
        <Flex gap="3" mb="3">
          <StatCard label="Posts" value={a.engagementAnalytics.posts} />
          <StatCard label="Avg Likes/Post" value={a.engagementAnalytics.avgLikes} />
        </Flex>
        <Flex gap="3">
          <StatCard label="Comments" value={a.engagementAnalytics.comments} />
          <StatCard label="Replies" value={a.engagementAnalytics.replies} />
        </Flex>
        <Text size="1" color="gray" mt="2" style={{ display: 'block' }}>Most active on {a.mostActiveDay}</Text>
      </Box>

      <Box>
        <Flex align="center" gap="2" mb="3">
          <TrendingUp size={14} color="var(--gray-11)" />
          <Heading size="3">Weekly Engagement</Heading>
        </Flex>
        <Sparkline values={a.weeklyEngagement} color="var(--jade-9)" />
      </Box>

      <Box>
        <Flex align="center" gap="2" mb="3">
          <Calendar size={14} color="var(--gray-11)" />
          <Heading size="3">Event Analytics</Heading>
        </Flex>
        <Flex gap="3">
          <StatCard label="Events This Month" value={a.eventAnalytics.eventsThisMonth} />
          <StatCard label="Avg Attendance" value={a.eventAnalytics.avgAttendance} />
        </Flex>
        <Box mt="3">
          <StatCard label="Attendance Rate" value={`${a.eventAnalytics.attendanceRate}%`} />
        </Box>
      </Box>

      <Box>
        <Flex align="center" gap="2" mb="3">
          <ThumbsUp size={14} color="var(--gray-11)" />
          <Heading size="3">Top Posts</Heading>
        </Flex>
        {a.topPosts.length === 0 ? (
          <Text size="2" color="gray">No posts yet.</Text>
        ) : (
          <Flex direction="column" gap="2">
            {a.topPosts.map((p) => (
              <Flex key={p.id} align="center" justify="between" py="2" style={{ borderBottom: '1px solid var(--gray-4)' }}>
                <Text size="2" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 220 }}>{p.text}</Text>
                <Flex align="center" gap="1">
                  <ThumbsUp size={12} color="var(--gray-9)" />
                  <Text size="1" color="gray">{p.likes}</Text>
                </Flex>
              </Flex>
            ))}
          </Flex>
        )}
      </Box>

      <Box>
        <Flex align="center" gap="2" mb="3">
          <Trophy size={14} color="var(--gray-11)" />
          <Heading size="3">Top Contributors</Heading>
        </Flex>
        <Flex direction="column" gap="2">
          {a.topContributors.map((m) => (
            <Flex key={m.id} align="center" gap="3">
              <Box style={{ width: 32, height: 32, borderRadius: '50%', background: m.avatarColor, flexShrink: 0 }} />
              <Box>
                <Text size="2" weight="bold" style={{ display: 'block' }}>{m.name}</Text>
                <Text size="1" color="gray">{m.role || 'Member'}</Text>
              </Box>
            </Flex>
          ))}
        </Flex>
      </Box>
    </Flex>
  )
}

export default function ModeratorPanelScreen({ communities, posts, setPosts }) {
  const navigate = useNavigate()
  const { id } = useParams()
  const community = communities.find((c) => c.id === id)
  const [tab, setTab] = useState('Moderator')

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

  if (community.creatorId !== 'me') {
    return (
      <PhoneShell>
        <Flex direction="column" align="center" justify="center" style={{ flex: 1 }} gap="3" px="5">
          <PersonIcon width="28" height="28" style={{ color: 'var(--gray-8)' }} />
          <Text color="gray" align="center">Only this community&apos;s creator can open the Moderator Panel.</Text>
          <Button onClick={() => navigate(-1)}>Go Back</Button>
        </Flex>
      </PhoneShell>
    )
  }

  return (
    <PhoneShell>
      <Flex direction="column" pb="6">
        <Flex align="center" justify="between" px="5" py="3" flexShrink="0">
          <IconButton variant="ghost" color="gray" onClick={() => navigate(-1)} aria-label="Back">
            <ArrowLeftIcon width="20" height="20" />
          </IconButton>
          <Text size="3" weight="bold" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 220 }}>
            {community.name}
          </Text>
          <Box style={{ width: 32 }} />
        </Flex>

        <Flex align="center" gap="2" px="5" pb="2">
          {['Moderator', 'Analyst'].map((t) => (
            <Box
              key={t}
              className="tap-target"
              onClick={() => setTab(t)}
              style={{
                padding: '6px 14px',
                borderRadius: 999,
                background: tab === t ? 'var(--accent-9)' : 'var(--gray-3)',
                color: tab === t ? 'white' : 'var(--gray-11)',
                fontSize: 13,
                fontWeight: 600,
              }}
            >
              {t}
            </Box>
          ))}
        </Flex>

        {tab === 'Moderator' && <ModeratorTab community={community} posts={posts} setPosts={setPosts} navigate={navigate} />}
        {tab === 'Analyst' && <AnalystTab community={community} posts={posts} />}
      </Flex>
    </PhoneShell>
  )
}
