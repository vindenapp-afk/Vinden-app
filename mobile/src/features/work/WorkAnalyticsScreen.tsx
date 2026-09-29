import { ScrollView } from 'react-native'
import { router } from 'expo-router'
import { Box, Text, IconButton } from '@hatch/ui'
import { QueryBoundary } from '../../components/QueryBoundary'
import { useMyWorkAnalytics } from '../../services/works.hooks'

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <Box flex={1} borderWidth={1} borderRadius={4} padding={4} style={{ borderColor: 'rgba(0,0,0,0.1)' }}>
      <Text variant="caption" color="textMuted" style={{ letterSpacing: 0.3, marginBottom: 4 }}>
        {label.toUpperCase()}
      </Text>
      <Text variant="display">{value}</Text>
      {sub ? <Text variant="caption" color="textMuted">{sub}</Text> : null}
    </Box>
  )
}

function AnalyticsBody() {
  const { data } = useMyWorkAnalytics() as { data: any }
  return (
    <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 48, gap: 20 }}>
      <Text variant="body" color="textMuted">
        How your published work is doing across all your portfolio posts.
      </Text>
      <Box flexDirection="row" gap={3}>
        <Stat label="Views · 7d" value={String((data.viewsThisWeek ?? 0).toLocaleString())} />
        <Stat label="Views · 30d" value={String((data.viewsThisMonth ?? 0).toLocaleString())} />
      </Box>
      <Box flexDirection="row" gap={3}>
        <Stat label="Recruiter views · 7d" value={String((data.recruiterViewsThisWeek ?? 0).toLocaleString())} />
        <Stat label="Trending skill" value={data.trendingSkill || '—'} sub="Most vouched in the last 30 days" />
      </Box>
    </ScrollView>
  )
}

// Port of frontend/src/features/work/WorkAnalyticsScreen.jsx.
export default function WorkAnalyticsScreen() {
  return (
    <Box flex={1} backgroundColor="bg">
      <Box flexDirection="row" alignItems="center" gap={3} paddingHorizontal={5} paddingVertical={3}>
        <IconButton name="arrowLeft" accessibilityLabel="Back" variant="ghost" color="neutral" onPress={() => router.back()} />
        <Text variant="heading">Work Analytics</Text>
      </Box>
      <QueryBoundary>
        <AnalyticsBody />
      </QueryBoundary>
    </Box>
  )
}
