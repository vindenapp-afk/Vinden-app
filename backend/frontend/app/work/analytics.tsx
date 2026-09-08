/**
 * Work Analytics + Reputation. Figma "Analytics / Dashboard" (8741:2925) + "Profile / Reputation ·
 * Own" (8742:3009). Your own work stats (views this week/month, recruiter views, trending skill)
 * plus your reputation — vouches received per skill.
 *   GET /me/work-analytics · GET /auth/me (for the app user id) · GET /users/:id/vouches-received
 */
import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { useTheme } from '@shopify/restyle';
import { Box, Text, Button, Icon, IconButton } from '@hatch/ui';
import type { Theme } from '@hatch/ui';
import { useWorks, formatWorkCount, titleCase, type MyWorkAnalytics, type VouchReceived } from '@/lib/works';

function StatCard({ label, value, icon }: { label: string; value: string; icon: 'eye' | 'user' | 'check' }) {
  return (
    <Box flex={1} backgroundColor="surfaceHover" borderRadius={5} padding={4} gap={2}>
      <Icon name={icon} size="md" color="accent" />
      <Text variant="heading">{value}</Text>
      <Text variant="caption" color="textMuted">{label}</Text>
    </Box>
  );
}

export default function WorkAnalyticsScreen() {
  const theme = useTheme<Theme>();
  const { myAnalytics, vouchesReceived, getMe } = useWorks();

  const [analytics, setAnalytics] = useState<MyWorkAnalytics | null>(null);
  const [reputation, setReputation] = useState<VouchReceived[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setError(null);
      // Reputation is a bonus panel: a failure there must not blank the stats,
      // so it resolves independently of the analytics call.
      const [stats, me] = await Promise.all([myAnalytics(), getMe().catch(() => ({ id: undefined }))]);
      setAnalytics(stats);
      if (me?.id) setReputation(await vouchesReceived(me.id).catch(() => []));
    } catch (e: any) {
      setError(e?.message ?? 'Could not load your analytics.');
    } finally {
      setLoading(false);
    }
  }, [myAnalytics, getMe, vouchesReceived]);

  useEffect(() => {
    load();
  }, [load]);

  const totalVouches = reputation.reduce((sum, r) => sum + r.vouchCount, 0);

  return (
    <Box flex={1} backgroundColor="bg">
      <SafeAreaView style={{ flex: 1 }} edges={['top']}>
        <Box flexDirection="row" alignItems="center" paddingHorizontal={2} paddingVertical={1} borderBottomWidth={1} borderColor="border">
          <IconButton name="chevronLeft" accessibilityLabel="Back" variant="ghost" color="neutral" size={2} onPress={() => router.back()} />
          <Text variant="title" numberOfLines={1} style={{ flex: 1, textAlign: 'center' }}>Your work</Text>
          <Box width={44} />
        </Box>

        {loading ? (
          <Box flex={1} alignItems="center" justifyContent="center"><ActivityIndicator color={theme.colors.accent} /></Box>
        ) : error ? (
          <Box flex={1} alignItems="center" justifyContent="center" gap={3} padding={6}>
            <Icon name="eyeOff" size="lg" color="textMuted" />
            <Text variant="body" color="textMuted" style={{ textAlign: 'center' }}>{error}</Text>
            <Button variant="soft" color="accent" size={2} onPress={load}>Try again</Button>
          </Box>
        ) : (
          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ padding: 16, gap: 20 }}>
            {/* Analytics */}
            <Box gap={3}>
              <Text variant="bodyStrong">Analytics</Text>
              <Box flexDirection="row" gap={3}>
                <StatCard label="Views this week" value={formatWorkCount(analytics?.viewsThisWeek ?? 0)} icon="eye" />
                <StatCard label="Views this month" value={formatWorkCount(analytics?.viewsThisMonth ?? 0)} icon="eye" />
              </Box>
              <Box flexDirection="row" gap={3}>
                <StatCard label="Recruiter views (wk)" value={formatWorkCount(analytics?.recruiterViewsThisWeek ?? 0)} icon="user" />
                <StatCard label="Total vouches" value={formatWorkCount(totalVouches)} icon="check" />
              </Box>
              {analytics?.trendingSkill ? (
                <Box flexDirection="row" alignItems="center" gap={2} backgroundColor="accentSubtle" borderRadius={5} padding={4}>
                  <Icon name="tag" size="md" color="accent" />
                  <Text variant="label" color="accentText">Trending skill this month: <Text variant="bodyStrong" color="accentText">{titleCase(analytics.trendingSkill)}</Text></Text>
                </Box>
              ) : null}
            </Box>

            {/* Reputation */}
            <Box gap={3}>
              <Text variant="bodyStrong">Your reputation</Text>
              {reputation.length === 0 ? (
                <Box alignItems="center" gap={2} paddingVertical={6}>
                  <Icon name="check" size="lg" color="textSubtle" />
                  <Text variant="body" color="textMuted" style={{ textAlign: 'center' }}>No vouches yet — publish work and others can vouch for your skills.</Text>
                </Box>
              ) : (
                reputation.map((r) => (
                  <Box key={r.skill} flexDirection="row" alignItems="center" justifyContent="space-between" paddingVertical={2} borderBottomWidth={1} borderColor="border">
                    <Text variant="body" color="text">{r.skill}</Text>
                    <Box flexDirection="row" alignItems="center" gap={3}>
                      <Text variant="label" color="textMuted">{formatWorkCount(r.voucherCount)} people</Text>
                      <Box flexDirection="row" alignItems="center" gap={1}>
                        <Icon name="check" size="sm" color="accent" />
                        <Text variant="label" color="accent">{formatWorkCount(r.vouchCount)}</Text>
                      </Box>
                    </Box>
                  </Box>
                ))
              )}
            </Box>

            <Box height={24} />
          </ScrollView>
        )}
      </SafeAreaView>
    </Box>
  );
}
