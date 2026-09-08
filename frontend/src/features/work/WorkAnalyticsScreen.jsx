import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Flex, Text, Heading, Box, IconButton, Button, Badge, DropdownMenu } from '@radix-ui/themes'
import { ArrowLeftIcon, DotsHorizontalIcon, PlusIcon, ChatBubbleIcon, EyeOpenIcon } from '@radix-ui/react-icons'
import { BarChart3, TrendingUp, Lock, Handshake, Download, Share2 } from 'lucide-react'
import PhoneShell from '../../components/PhoneShell.jsx'
import { getWorkAnalytics } from '../../data/workData.js'
import { SELF_PROFILE } from '../../data/profileData.js'

function StatCard({ label, value, changePct }) {
  return (
    <Box style={{ flex: 1, border: '1px solid var(--gray-5)', borderRadius: 'var(--radius-4)', padding: 14 }}>
      <Text size="1" weight="bold" color="gray" style={{ display: 'block', letterSpacing: 0.3, marginBottom: 6 }}>
        {label.toUpperCase()}
      </Text>
      <Text size="6" weight="bold" style={{ display: 'block' }}>{value}</Text>
      {changePct != null && (
        <Flex align="center" gap="1" mt="1">
          <TrendingUp size={13} color="var(--jade-9)" />
          <Text size="1" style={{ color: 'var(--jade-11)' }}>{changePct}% vs last week</Text>
        </Flex>
      )}
    </Box>
  )
}

function BlurredPanel({ label, onUnlock, children }) {
  return (
    <Box style={{ position: 'relative', borderRadius: 'var(--radius-4)', overflow: 'hidden' }}>
      <Box style={{ filter: 'blur(4px)', pointerEvents: 'none', userSelect: 'none' }}>{children}</Box>
      <Flex align="center" justify="center" style={{ position: 'absolute', inset: 0 }}>
        <UpgradePill label={label} onUnlock={onUnlock} />
      </Flex>
    </Box>
  )
}

function UpgradePill({ label, onUnlock }) {
  return (
    <Box
      className="tap-target"
      onClick={onUnlock}
      style={{
        background: 'var(--gray-12)',
        color: 'white',
        borderRadius: 999,
        padding: '8px 16px',
        fontSize: 13,
        fontWeight: 600,
        display: 'flex',
        alignItems: 'center',
        gap: 6,
      }}
    >
      <Lock size={13} /> {label}
    </Box>
  )
}

function SkeletonBlock({ height = 76 }) {
  return <Box style={{ height, borderRadius: 'var(--radius-3)', background: 'var(--gray-4)' }} />
}

function LoadingState() {
  return (
    <Flex direction="column" gap="4" px="5" pt="4">
      <Box style={{ width: 140, height: 14, borderRadius: 4, background: 'var(--gray-4)' }} />
      <Flex gap="3">
        <SkeletonBlock />
        <SkeletonBlock />
      </Flex>
      <Flex gap="3">
        <SkeletonBlock />
        <SkeletonBlock />
      </Flex>
      <SkeletonBlock height={90} />
      <Box style={{ width: 160, height: 14, borderRadius: 4, background: 'var(--gray-4)' }} />
      <SkeletonBlock height={120} />
    </Flex>
  )
}

function EmptyState({ navigate }) {
  return (
    <Flex direction="column" align="center" justify="center" gap="3" py="9" px="6">
      <Flex align="center" justify="center" style={{ width: 64, height: 64, borderRadius: '50%', background: 'var(--gray-3)' }}>
        <BarChart3 size={28} color="var(--gray-9)" />
      </Flex>
      <Text size="4" weight="bold">No analytics yet</Text>
      <Text size="2" color="gray" align="center">
        Publish your first work to see views, vouches and recruiter interest here.
      </Text>
      <Button size="2" onClick={() => navigate('/work/new')}>
        <PlusIcon /> Add your first work
      </Button>
    </Flex>
  )
}

function DashboardState({ analytics, onUnlock }) {
  return (
    <Flex direction="column" gap="5" px="5" pt="4" pb="6">
      <Flex align="center" justify="between">
        <Text size="2" color="gray">This week · {analytics.weekRange}</Text>
        <Badge color="gray" variant="soft" radius="full">Free plan</Badge>
      </Flex>

      <Flex gap="3">
        <StatCard label="Portfolio Views" value={analytics.portfolioViews} changePct={analytics.portfolioViewsChangePct} />
        <StatCard label="Vouches Gained" value={analytics.vouchesGained} changePct={analytics.vouchesGainedChangePct} />
      </Flex>
      <Flex gap="3">
        <StatCard label="Recruiter Interest" value={analytics.recruiterInterestCount} />
        <StatCard label="Trending Skill" value={analytics.trendingSkill?.skill || '—'} />
      </Flex>

      {analytics.trendingSkill && (
        <Box style={{ border: '1px solid var(--gray-5)', borderRadius: 'var(--radius-4)', padding: 14, background: 'var(--accent-2)' }}>
          <Text size="2">{analytics.trendingSkill.note}</Text>
        </Box>
      )}

      <Box>
        <Heading size="3" mb="3">Recruiter activity</Heading>
        <BlurredPanel label="See who they are — Upgrade" onUnlock={onUnlock}>
          <Flex direction="column" gap="3">
            {analytics.recruiterActivity.map((r) => (
              <Flex key={r.id} align="center" gap="3">
                <Flex align="center" justify="center" style={{ width: 32, height: 32, borderRadius: '50%', background: r.avatarColor, flexShrink: 0 }}>
                  <Text size="2" weight="bold" style={{ color: 'white' }}>{r.initials}</Text>
                </Flex>
                <Text size="2">{r.text}</Text>
              </Flex>
            ))}
          </Flex>
        </BlurredPanel>
      </Box>

      <Box>
        <Heading size="3" mb="3">Per-work performance</Heading>
        <Flex direction="column" gap="2">
          {analytics.perWorkPerformance.map((w) => (
            <Flex key={w.id} align="center" gap="3" py="2" style={{ borderBottom: '1px solid var(--gray-4)' }}>
              <Box style={{ width: 40, height: 40, borderRadius: 'var(--radius-3)', background: w.cover, flexShrink: 0 }} />
              <Box style={{ flex: 1, minWidth: 0 }}>
                <Text size="2" weight="bold" style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {w.title}
                </Text>
                <Flex align="center" gap="3" mt="1">
                  <Flex align="center" gap="1">
                    <EyeOpenIcon width="12" height="12" style={{ color: 'var(--gray-9)' }} />
                    <Text size="1" color="gray">{w.views}</Text>
                  </Flex>
                  <Flex align="center" gap="1">
                    <Handshake size={12} color="var(--gray-9)" />
                    <Text size="1" color="gray">{w.vouches}</Text>
                  </Flex>
                  <Flex align="center" gap="1">
                    <ChatBubbleIcon width="12" height="12" style={{ color: 'var(--gray-9)' }} />
                    <Text size="1" color="gray">{w.comments}</Text>
                  </Flex>
                </Flex>
              </Box>
            </Flex>
          ))}
        </Flex>
      </Box>

      <Box>
        <Flex align="center" gap="2" mb="3">
          <Heading size="3">Peer benchmark</Heading>
          <Badge color="amber" variant="soft" radius="full">Premium</Badge>
        </Flex>
        <BlurredPanel label="Unlock benchmarks" onUnlock={onUnlock}>
          <Flex direction="column" gap="2" p="3" style={{ border: '1px solid var(--gray-5)', borderRadius: 'var(--radius-4)' }}>
            <Text size="1" color="gray">You</Text>
            <Box style={{ height: 8, borderRadius: 999, background: 'var(--gray-4)', overflow: 'hidden' }}>
              <Box style={{ height: '100%', width: `${analytics.peerBenchmark.you * 100}%`, background: 'var(--accent-9)' }} />
            </Box>
            <Text size="1" color="gray" mt="2">Peers</Text>
            <Box style={{ height: 8, borderRadius: 999, background: 'var(--gray-4)', overflow: 'hidden' }}>
              <Box style={{ height: '100%', width: `${analytics.peerBenchmark.peers * 100}%`, background: 'var(--gray-8)' }} />
            </Box>
            <Text size="1" color="gray" mt="2">{analytics.peerBenchmark.caption}</Text>
          </Flex>
        </BlurredPanel>
      </Box>

      {analytics.recentActivity.length > 0 && (
        <Box>
          <Heading size="3" mb="3">Recent activity</Heading>
          <Flex direction="column" gap="3">
            {analytics.recentActivity.map((a) => (
              <Box key={a.id}>
                <Text size="2" style={{ display: 'block' }}>{a.text}</Text>
                <Text size="1" color="gray">{a.time}</Text>
              </Box>
            ))}
          </Flex>
        </Box>
      )}
    </Flex>
  )
}

export default function WorkAnalyticsScreen({ workPosts }) {
  const navigate = useNavigate()
  const [phase, setPhase] = useState('loading') // loading | ready
  const [upgradeToast, setUpgradeToast] = useState(false)

  const myPosts = (workPosts || []).filter((p) => SELF_PROFILE.workPostIds.includes(p.id) || p.authorId === 'me')

  useEffect(() => {
    const t = setTimeout(() => setPhase('ready'), 700)
    return () => clearTimeout(t)
  }, [])

  const handleUnlock = () => {
    setUpgradeToast(true)
    setTimeout(() => setUpgradeToast(false), 2200)
  }

  const analytics = phase === 'ready' ? getWorkAnalytics(myPosts) : null

  return (
    <PhoneShell>
      <Flex direction="column" pb="6">
        <Flex align="center" justify="between" px="5" py="3" flexShrink="0">
          <IconButton variant="ghost" color="gray" onClick={() => navigate(-1)} aria-label="Back">
            <ArrowLeftIcon width="20" height="20" />
          </IconButton>
          <Heading size="3">Creator Analytics</Heading>
          <DropdownMenu.Root>
            <DropdownMenu.Trigger>
              <IconButton variant="ghost" color="gray" aria-label="More">
                <DotsHorizontalIcon width="20" height="20" />
              </IconButton>
            </DropdownMenu.Trigger>
            <DropdownMenu.Content align="end">
              <DropdownMenu.Item>
                <Download size={14} /> Export Report
              </DropdownMenu.Item>
              <DropdownMenu.Item>
                <Share2 size={14} /> Share Analytics
              </DropdownMenu.Item>
            </DropdownMenu.Content>
          </DropdownMenu.Root>
        </Flex>

        {phase === 'loading' && <LoadingState />}
        {phase === 'ready' && myPosts.length === 0 && <EmptyState navigate={navigate} />}
        {phase === 'ready' && myPosts.length > 0 && <DashboardState analytics={analytics} onUnlock={handleUnlock} />}

        {upgradeToast && (
          <Box px="5">
            <Box style={{ background: 'var(--gray-12)', color: 'white', borderRadius: 'var(--radius-4)', padding: '12px 16px' }}>
              <Text size="2" style={{ color: 'white' }}>
                Upgrading isn&apos;t available in this preview — this button is just for show.
              </Text>
            </Box>
          </Box>
        )}
      </Flex>
    </PhoneShell>
  )
}
