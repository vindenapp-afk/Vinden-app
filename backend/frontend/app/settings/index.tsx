/**
 * Settings hub (Figma "Settings" 5780:17291) — inside the Profile section.
 * Icon list of categories; rows open a sub-page or an existing screen. Categories with
 * no backend (Integrations, Billing & Payments, Campus Representative) are shown but flagged.
 */
import React from 'react';
import { Alert, Pressable, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { Box, Text, Icon, IconButton } from '@hatch/ui';

type IconName = 'home' | 'user' | 'edit' | 'eye' | 'bell' | 'link' | 'bookmark' | 'lock' | 'heart' | 'download' | 'tag' | 'settings';

type Row =
  | { icon: IconName; label: string; go: () => void }
  | { icon: IconName; label: string; soon: string };

const soon = (msg: string) => () => Alert.alert('Coming soon', msg);

const ROWS: Row[] = [
  { icon: 'home', label: 'Company', go: () => router.push('/company') },
  { icon: 'user', label: 'Account', go: () => router.push('/settings/account') },
  { icon: 'edit', label: 'Profile', go: () => router.push('/profile/edit') },
  { icon: 'eye', label: 'Privacy & Visibility', go: () => router.push('/settings/privacy') },
  { icon: 'bell', label: 'Notifications', go: () => router.push('/settings/notifications') },
  { icon: 'link', label: 'Integrations', soon: 'Integrations aren’t available yet.' },
  { icon: 'bookmark', label: 'Communities & Feed', go: () => router.push('/settings/communities-feed') },
  { icon: 'lock', label: 'Security & Access', go: () => router.push('/sessions') },
  { icon: 'heart', label: 'Campus Representative', soon: 'The campus programme isn’t available yet.' },
  { icon: 'download', label: 'Data & Legal', go: () => router.push('/settings/data-legal') },
  { icon: 'tag', label: 'Billing & Payments', soon: 'Billing isn’t available yet.' },
  { icon: 'settings', label: 'Advanced', soon: 'Advanced settings are coming soon.' },
];

export default function SettingsHubScreen() {
  return (
    <Box flex={1} backgroundColor="bg">
      <SafeAreaView style={{ flex: 1 }} edges={['top']}>
        <Box flexDirection="row" alignItems="center" justifyContent="space-between" paddingHorizontal={2} paddingVertical={1} borderBottomWidth={1} borderColor="border">
          <IconButton name="arrowLeft" accessibilityLabel="Back" variant="ghost" color="neutral" size={2} onPress={() => router.back()} />
          <Text variant="title">Settings</Text>
          <IconButton name="comment" accessibilityLabel="Help" variant="ghost" color="neutral" size={2} onPress={soon('Help & support is coming soon.')} />
        </Box>

        <ScrollView showsVerticalScrollIndicator={false}>
          {ROWS.map((r) => (
            <Pressable key={r.label} onPress={'go' in r ? r.go : soon(r.soon)} accessibilityRole="button" accessibilityLabel={r.label}>
              <Box flexDirection="row" alignItems="center" gap={3} paddingHorizontal={4} paddingVertical={3} borderBottomWidth={1} borderColor="border">
                <Icon name={r.icon} size="lg" color="text" />
                <Text variant="subtitle" style={{ flex: 1 }}>{r.label}</Text>
                <Icon name="arrowRight" size="sm" color="textSubtle" />
              </Box>
            </Pressable>
          ))}
        </ScrollView>
      </SafeAreaView>
    </Box>
  );
}
