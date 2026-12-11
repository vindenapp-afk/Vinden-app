import { useNavigate } from 'react-router-dom'
import { Flex, Text, Heading, Box, IconButton, Button } from '@radix-ui/themes'
import { ArrowLeftIcon } from '@radix-ui/react-icons'
import PhoneShell from '../../components/PhoneShell.jsx'
import QueryBoundary from '../../components/QueryBoundary.jsx'
import { useMyWorkAnalytics } from '../../services/works.hooks.js'
import { goBack } from '../../utils/goBack.js'

function Stat({ label, value, sub }) {
  return (
    <Box style={{ flex: 1, border: '1px solid var(--gray-5)', borderRadius: 'var(--radius-4)', padding: 14 }}>
      <Text size="1" weight="bold" color="gray" style={{ display: 'block', letterSpacing: 0.3, marginBottom: 4 }}>
        {label.toUpperCase()}
      </Text>
      <Text size="6" weight="bold" style={{ display: 'block' }}>{value}</Text>
      {sub && <Text size="1" color="gray">{sub}</Text>}
    </Box>
  )
}

function AnalyticsBody() {
  const { data } = useMyWorkAnalytics()
  return (
    <Flex direction="column" px="5" gap="5" pb="6">
      <Text size="2" color="gray">
        How your published work is doing across all your portfolio posts.
      </Text>
      <Flex gap="3">
        <Stat label="Views · 7d" value={(data.viewsThisWeek ?? 0).toLocaleString()} />
        <Stat label="Views · 30d" value={(data.viewsThisMonth ?? 0).toLocaleString()} />
      </Flex>
      <Flex gap="3">
        <Stat label="Recruiter views · 7d" value={(data.recruiterViewsThisWeek ?? 0).toLocaleString()} />
        <Stat label="Trending skill" value={data.trendingSkill || '—'} sub="Most vouched in the last 30 days" />
      </Flex>
    </Flex>
  )
}

export default function WorkAnalyticsScreen() {
  const navigate = useNavigate()
  return (
    <PhoneShell>
      <Flex direction="column" pb="6">
        <Flex align="center" gap="3" px="5" py="3" flexShrink="0">
          <IconButton variant="ghost" color="gray" onClick={() => goBack(navigate)} aria-label="Back">
            <ArrowLeftIcon width="20" height="20" />
          </IconButton>
          <Heading size="5">Work Analytics</Heading>
        </Flex>
        <QueryBoundary
          fallback={(err, retry) => (
            <Flex direction="column" align="center" justify="center" style={{ flex: 1 }} gap="3" px="6">
              <Text color="gray">{err?.message || 'Could not load analytics.'}</Text>
              <Button variant="soft" onClick={retry}>Retry</Button>
            </Flex>
          )}
        >
          <AnalyticsBody />
        </QueryBoundary>
      </Flex>
    </PhoneShell>
  )
}
