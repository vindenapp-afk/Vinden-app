import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Flex, Text, Heading, Box, IconButton, Button, Badge, Spinner } from '@radix-ui/themes'
import { ArrowLeftIcon, PersonIcon } from '@radix-ui/react-icons'
import { Users, TrendingUp, Calendar, ThumbsUp, Trophy } from 'lucide-react'
import PhoneShell from '../../components/PhoneShell.jsx'
import QueryBoundary from '../../components/QueryBoundary.jsx'
import {
  useCommunity,
  useJoinRequests,
  useCommunityReports,
  useCommunityAnalytics,
  useCommunityAdmin,
} from '../../services/communities.hooks.js'
import { avatarColorFor } from '../../services/feed.js'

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
  if (!values || values.length === 0) return <Text size="2" color="gray">No data yet.</Text>
  const max = Math.max(...values, 1)
  return (
    <Flex align="end" gap="2" style={{ height: 70 }}>
      {values.map((v, i) => (
        <Box key={i} style={{ flex: 1, height: `${(v / max) * 100}%`, minHeight: 4, borderRadius: 3, background: color }} />
      ))}
    </Flex>
  )
}

function ModeratorTab({ id, canModerate, navigate }) {
  const requests = useJoinRequests(id, canModerate)
  const reports = useCommunityReports(id, 'pending', canModerate)
  const { approveJoin, declineJoin, actionReport } = useCommunityAdmin(id)

  return (
    <Flex direction="column" gap="5" px="5" pt="4" pb="6">
      <Box>
        <Heading as="h2" size="3" mb="2">
          Join Requests {requests.data ? `(${requests.data.length})` : ''}
        </Heading>
        {requests.isLoading && <Spinner />}
        {requests.error && <Text size="2" color="gray">You can’t review join requests here.</Text>}
        {requests.data?.length === 0 && <Text size="2" color="gray">No pending requests.</Text>}
        <Flex direction="column" gap="3">
          {(requests.data ?? []).map((r) => (
            <Flex key={r.requestId} align="center" justify="between" style={{ border: '1px solid var(--gray-5)', borderRadius: 'var(--radius-4)', padding: 12 }}>
              <Flex align="center" gap="3" style={{ minWidth: 0 }}>
                <Box style={{ width: 32, height: 32, borderRadius: '50%', background: avatarColorFor(r.userId), flexShrink: 0 }} />
                <Box style={{ minWidth: 0 }}>
                  <Text size="2" weight="bold" style={{ display: 'block' }}>Member</Text>
                  <Text size="1" color="gray">Requested {new Date(r.createdAt).toLocaleDateString()}</Text>
                </Box>
              </Flex>
              <Flex gap="2" flexShrink="0">
                <Button size="1" variant="soft" color="gray" disabled={declineJoin.isPending} onClick={() => declineJoin.mutate(r.requestId)}>Decline</Button>
                <Button size="1" disabled={approveJoin.isPending} onClick={() => approveJoin.mutate(r.requestId)}>Approve</Button>
              </Flex>
            </Flex>
          ))}
        </Flex>
      </Box>

      <Box>
        <Heading as="h2" size="3" mb="2">
          Reports {reports.data ? `(${reports.data.length})` : ''}
        </Heading>
        {reports.isLoading && <Spinner />}
        {reports.error && <Text size="2" color="gray">You can’t review reports here.</Text>}
        {reports.data?.length === 0 && <Text size="2" color="gray">Nothing reported right now.</Text>}
        <Flex direction="column" gap="3">
          {(reports.data ?? []).map((rep) => {
            const target = rep.target ?? {}
            return (
              <Box key={rep.reportId ?? rep.id} style={{ border: '1px solid var(--gray-5)', borderRadius: 'var(--radius-4)', padding: 12 }}>
                <Flex align="center" gap="2" mb="1">
                  <Badge color="red" variant="soft" radius="full">{target.type ?? 'report'}</Badge>
                  <Text size="2" weight="bold">{rep.reason}</Text>
                </Flex>
                {target.preview && (
                  <Text size="2" color="gray" style={{ display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden', marginBottom: 8 }}>
                    {target.preview}
                  </Text>
                )}
                <Flex gap="2">
                  <Button size="1" variant="soft" color="gray" disabled={actionReport.isPending} onClick={() => actionReport.mutate({ reportId: rep.reportId ?? rep.id, action: 'dismiss' })}>
                    Dismiss
                  </Button>
                  <Button size="1" color="red" variant="soft" disabled={actionReport.isPending} onClick={() => actionReport.mutate({ reportId: rep.reportId ?? rep.id, action: 'remove' })}>
                    Remove content
                  </Button>
                </Flex>
              </Box>
            )
          })}
        </Flex>
      </Box>

      <Flex direction="column" gap="2">
        <Flex align="center" justify="between" py="2" className="tap-target" onClick={() => navigate(`/community/${id}/roles`)} style={{ borderBottom: '1px solid var(--gray-4)' }}>
          <Text size="2" weight="medium">Manage Roles</Text>
          <Text size="2" color="accent">Open</Text>
        </Flex>
        <Flex align="center" justify="between" py="2" className="tap-target" onClick={() => navigate(`/community/${id}/members`)}>
          <Text size="2" weight="medium">All Members</Text>
          <Text size="2" color="accent">Open</Text>
        </Flex>
      </Flex>
    </Flex>
  )
}

function AnalystTab({ id, canView }) {
  const { data, isLoading, error } = useCommunityAnalytics(id, '30', canView)

  if (isLoading) return <Flex justify="center" py="8"><Spinner /></Flex>
  if (error || !data) {
    return (
      <Flex direction="column" align="center" py="8" gap="2" px="5">
        <Text size="2" color="gray" align="center">Analytics aren’t available to you for this community.</Text>
      </Flex>
    )
  }

  const m = data.memberMetrics ?? {}
  const e = data.engagement ?? {}
  const growth = (m.growthSeries ?? []).map((g) => g.activity ?? 0)

  return (
    <Flex direction="column" gap="5" px="5" pt="4" pb="6">
      <Box>
        <Heading as="h2" size="3" mb="3">Members</Heading>
        <Flex gap="3" mb="3">
          <StatCard label="Members" value={(m.currentMemberCount ?? 0).toLocaleString()} />
          <StatCard label="Joined" value={`+${m.joined ?? 0}`} />
        </Flex>
        <StatCard label="Left" value={m.left ?? 0} />
      </Box>

      <Box>
        <Flex align="center" gap="2" mb="3">
          <Users size={14} color="var(--gray-11)" />
          <Heading as="h2" size="3">Activity ({data.range ?? '30'}d)</Heading>
        </Flex>
        <Sparkline values={growth} />
      </Box>

      <Box>
        <Heading as="h2" size="3" mb="3">Engagement</Heading>
        <Flex gap="3" mb="3">
          <StatCard label="Posts" value={e.postsCreated ?? 0} />
          <StatCard label="Reactions" value={e.reactions ?? 0} />
        </Flex>
        <Flex gap="3">
          <StatCard label="Comments" value={e.comments ?? 0} />
          <StatCard label="Events" value={e.eventsCreated ?? 0} />
        </Flex>
      </Box>

      {(data.weeklyActivity ?? []).length > 0 && (
        <Box>
          <Flex align="center" gap="2" mb="3">
            <TrendingUp size={14} color="var(--gray-11)" />
            <Heading as="h2" size="3">Weekly Activity</Heading>
          </Flex>
          <Sparkline values={data.weeklyActivity} color="var(--jade-9)" />
        </Box>
      )}

      {(data.topPosts ?? []).length > 0 && (
        <Box>
          <Flex align="center" gap="2" mb="3">
            <ThumbsUp size={14} color="var(--gray-11)" />
            <Heading as="h2" size="3">Top Posts</Heading>
          </Flex>
          <Flex direction="column" gap="2">
            {data.topPosts.map((p) => (
              <Flex key={p.id} align="center" justify="between" py="2" style={{ borderBottom: '1px solid var(--gray-4)' }}>
                <Text size="2" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 220 }}>
                  {p.contentText || 'Untitled post'}
                </Text>
                <Flex align="center" gap="1">
                  <ThumbsUp size={12} color="var(--gray-9)" />
                  <Text size="1" color="gray">{p.likeCount ?? 0}</Text>
                </Flex>
              </Flex>
            ))}
          </Flex>
        </Box>
      )}

      {(data.topContributors ?? []).length > 0 && (
        <Box>
          <Flex align="center" gap="2" mb="3">
            <Trophy size={14} color="var(--gray-11)" />
            <Heading as="h2" size="3">Top Contributors</Heading>
          </Flex>
          <Flex direction="column" gap="2">
            {data.topContributors.map((c, i) => (
              <Flex key={c.userId ?? c.id ?? i} align="center" gap="3">
                <Box style={{ width: 32, height: 32, borderRadius: '50%', background: avatarColorFor(c.userId ?? String(i)), flexShrink: 0 }} />
                <Text size="2" weight="bold">{c.name || c.username || 'Member'}</Text>
              </Flex>
            ))}
          </Flex>
        </Box>
      )}

      {(data.eventAnalytics) && (
        <Box>
          <Flex align="center" gap="2" mb="3">
            <Calendar size={14} color="var(--gray-11)" />
            <Heading as="h2" size="3">Events</Heading>
          </Flex>
          <StatCard label="RSVPs" value={e.rsvps ?? 0} />
        </Box>
      )}
    </Flex>
  )
}

function PanelView({ id }) {
  const navigate = useNavigate()
  const { data: community } = useCommunity(id)
  const [tab, setTab] = useState('Moderator')

  const role = community.myRole
  const canModerate = role === 'admin' || role === 'moderator'
  const canAnalyse = role === 'admin' || role === 'analyst'

  if (!canModerate && !canAnalyse) {
    return (
      <Flex direction="column" align="center" justify="center" style={{ flex: 1 }} gap="3" px="5">
        <PersonIcon width="28" height="28" style={{ color: 'var(--gray-8)' }} />
        <Text color="gray" align="center">Only this community’s admins, moderators, or analysts can open this panel.</Text>
        <Button onClick={() => navigate(-1)}>Go Back</Button>
      </Flex>
    )
  }

  const tabs = [canModerate && 'Moderator', canAnalyse && 'Analyst'].filter(Boolean)
  const active = tabs.includes(tab) ? tab : tabs[0]

  return (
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

      {tabs.length > 1 && (
        <Flex align="center" gap="2" px="5" pb="2">
          {tabs.map((t) => (
            <Box
              key={t}
              className="tap-target"
              onClick={() => setTab(t)}
              style={{
                padding: '6px 14px',
                borderRadius: 999,
                background: active === t ? 'var(--accent-9)' : 'var(--gray-3)',
                color: active === t ? 'white' : 'var(--gray-11)',
                fontSize: 13,
                fontWeight: 600,
              }}
            >
              {t}
            </Box>
          ))}
        </Flex>
      )}

      {active === 'Moderator' && <ModeratorTab id={id} canModerate={canModerate} navigate={navigate} />}
      {active === 'Analyst' && <AnalystTab id={id} canView={canAnalyse} />}
    </Flex>
  )
}

export default function ModeratorPanelScreen() {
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
        <PanelView id={id} />
      </QueryBoundary>
    </PhoneShell>
  )
}
