/**
 * My companies — the companies you administer, with a create CTA. Figma 7604:21749 (empty state).
 *   GET /companies/mine
 */
import React, { useCallback, useState } from 'react';
import { ActivityIndicator, FlatList, Image, Pressable, RefreshControl } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useFocusEffect } from 'expo-router';
import { useTheme } from '@shopify/restyle';
import { Box, Text, Icon, IconButton, Button } from '@hatch/ui';
import type { Theme } from '@hatch/ui';
import { useCompany, compactCount, type ApiCompanyListItem } from '@/lib/company';

export default function MyCompaniesScreen() {
  const theme = useTheme<Theme>();
  const { mine } = useCompany();
  const [items, setItems] = useState<ApiCompanyListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await mine();
      setItems(res.items ?? []);
    } catch {
      setItems([]);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [mine]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  return (
    <Box flex={1} backgroundColor="bg">
      <SafeAreaView style={{ flex: 1 }} edges={['top']}>
        <Box flexDirection="row" alignItems="center" justifyContent="space-between" paddingHorizontal={2} paddingVertical={1} borderBottomWidth={1} borderColor="border">
          <IconButton name="chevronLeft" accessibilityLabel="Back" variant="ghost" color="neutral" size={2} onPress={() => router.back()} />
          <Text variant="title">Companies</Text>
          <IconButton name="plus" accessibilityLabel="New company" variant="ghost" color="accent" size={2} onPress={() => router.push('/company/new')} />
        </Box>

        <FlatList removeClippedSubviews={false}
          data={items}
          keyExtractor={(c) => c.id}
          contentContainerStyle={items.length === 0 ? { flexGrow: 1 } : undefined}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} tintColor={theme.colors.accent} />}
          renderItem={({ item }) => (
            <Pressable onPress={() => router.push({ pathname: '/company/[id]', params: { id: item.id } })} accessibilityRole="button">
              <Box flexDirection="row" alignItems="center" gap={3} paddingHorizontal={4} paddingVertical={3} borderBottomWidth={1} borderColor="border">
                <Box width={52} height={52} borderRadius={4} overflow="hidden" backgroundColor="surfaceHover" alignItems="center" justifyContent="center">
                  {item.logoUrl ? <Image source={{ uri: item.logoUrl }} style={{ width: '100%', height: '100%' }} resizeMode="cover" /> : <Text variant="title" color="textMuted">{item.name.charAt(0)}</Text>}
                </Box>
                <Box flex={1} gap={0.5}>
                  <Text variant="bodyStrong" numberOfLines={1}>{item.name}</Text>
                  {item.tagline ? <Text variant="caption" color="textMuted" numberOfLines={1}>{item.tagline}</Text> : null}
                  <Text variant="caption" color="textSubtle">{compactCount(item.followerCount)} followers · {compactCount(item.memberCount)} members</Text>
                </Box>
                <Icon name="chevronRight" size="sm" color="textSubtle" />
              </Box>
            </Pressable>
          )}
          showsVerticalScrollIndicator={false}
          ListEmptyComponent={
            loading ? (
              <Box flex={1} alignItems="center" justifyContent="center" paddingVertical={10}><ActivityIndicator color={theme.colors.accent} /></Box>
            ) : (
              <Box flex={1} alignItems="center" justifyContent="center" gap={3} padding={8}>
                <Box width={64} height={64} borderRadius="full" backgroundColor="accentSubtle" alignItems="center" justifyContent="center">
                  <Icon name="tag" size="lg" color="accent" />
                </Box>
                <Text variant="title" style={{ textAlign: 'center' }}>Start your company</Text>
                <Text variant="body" color="textMuted" style={{ textAlign: 'center' }}>Create a company page to share updates, culture, and open roles.</Text>
                <Button variant="solid" color="accent" size={2} onPress={() => router.push('/company/new')}>Create a company</Button>
              </Box>
            )
          }
        />
      </SafeAreaView>
    </Box>
  );
}
