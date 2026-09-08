/**
 * Settings · Data & Legal (Figma "Settings - Data & Legal" 5801:19501).
 * Policy links + data export + account/data deletion.
 *   POST /settings/account/export · POST /settings/account/delete[/cancel]
 * Policy URLs are placeholders until the legal pages are hosted (flagged).
 */
import React, { useState } from 'react';
import { Alert, Linking, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { useTheme } from '@shopify/restyle';
import { Box, Text, Button, IconButton } from '@hatch/ui';
import type { Theme } from '@hatch/ui';
import { useSettings } from '@/lib/settings';

const PRIVACY_URL = 'https://hatch.app/legal/privacy';
const TERMS_URL = 'https://hatch.app/legal/terms';

function Row({ title, action }: { title: string; action: React.ReactNode }) {
  return (
    <Box paddingHorizontal={4} paddingVertical={4} gap={2} borderBottomWidth={1} borderColor="border">
      <Text variant="bodyStrong">{title}</Text>
      <Box alignItems="flex-start">{action}</Box>
    </Box>
  );
}

export default function DataLegalScreen() {
  const theme = useTheme<Theme>();
  const { exportAccountData, requestAccountDeletion } = useSettings();
  const [deletionRequested, setDeletionRequested] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  const open = (url: string) => Linking.openURL(url).catch(() => Alert.alert('Unavailable', 'This page isn’t available yet.'));

  const requestExport = async () => {
    setBusy('export');
    try {
      await exportAccountData();
      Alert.alert('Export requested', 'We’ll email you a link to download your data.');
    } catch (e: any) {
      Alert.alert('Could not request export', e?.message ?? 'Please try again.');
    } finally {
      setBusy(null);
    }
  };

  const requestDeletion = () => {
    Alert.alert('Delete my data', 'This requests deletion of your account data. This can’t be undone once processed.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Request deletion',
        style: 'destructive',
        onPress: async () => {
          setBusy('delete');
          try {
            await requestAccountDeletion();
            setDeletionRequested(true);
            Alert.alert('Request sent', 'Your deletion request has been received.');
          } catch (e: any) {
            Alert.alert('Could not request deletion', e?.message ?? 'Please try again.');
          } finally {
            setBusy(null);
          }
        },
      },
    ]);
  };

  return (
    <Box flex={1} backgroundColor="bg">
      <SafeAreaView style={{ flex: 1 }} edges={['top']}>
        <Box flexDirection="row" alignItems="center" justifyContent="space-between" paddingHorizontal={2} paddingVertical={1} borderBottomWidth={1} borderColor="border">
          <IconButton name="close" accessibilityLabel="Back" variant="ghost" color="neutral" size={2} onPress={() => router.back()} />
          <Text variant="title">Data & Legal</Text>
          <Box width={40} />
        </Box>

        <ScrollView showsVerticalScrollIndicator={false}>
          <Row title="Privacy policy & Terms" action={<Button variant="soft" color="accent" size={1} onPress={() => open(PRIVACY_URL)}>Read again</Button>} />
          <Row title="Attached Agreements" action={<Button variant="soft" color="accent" size={1} onPress={() => open(TERMS_URL)}>Read again</Button>} />
          <Row title="Download my data" action={<Button variant="soft" color="accent" size={1} loading={busy === 'export'} onPress={requestExport}>Request Export</Button>} />
          <Row
            title="Delete my data"
            action={<Button variant="soft" color="error" size={1} loading={busy === 'delete'} disabled={deletionRequested} onPress={requestDeletion}>{deletionRequested ? 'Requested' : 'Request Deletion'}</Button>}
          />
          <Row
            title="Delete account"
            action={
              deletionRequested ? (
                <Box borderRadius="full" paddingHorizontal={3} paddingVertical={1} style={{ backgroundColor: theme.controlColors.error.soft.bg }}>
                  <Text variant="label" style={{ color: theme.controlColors.error.soft.fg }}>Sent Request</Text>
                </Box>
              ) : (
                <Text variant="caption" color="textMuted">Request deletion above to close your account.</Text>
              )
            }
          />
        </ScrollView>
      </SafeAreaView>
    </Box>
  );
}
