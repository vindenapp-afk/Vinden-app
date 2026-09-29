import { useState } from 'react'
import { Alert, Pressable } from 'react-native'
import { router } from 'expo-router'
import { Box, Text, IconButton, Button, Icon } from '@hatch/ui'
import { useAccountLifecycle } from '../../services/settings.hooks'

// Legal documents are stubs on the web app too (ComingSoon screens — the
// actual Terms/Privacy/Guidelines text exists in Figma but was never built
// out on either client).
const LEGAL_LINKS = ['Terms of Service', 'Privacy Policy', 'Community Guidelines']

// Port of frontend/src/features/profile/DataLegalSettingsScreen.jsx. Drops
// the web's "Clear local data" section — that clears browser-only mock
// state that has no mobile equivalent.
export default function DataLegalSettingsScreen() {
  const { exportData, requestDeletion } = useAccountLifecycle()
  const [exportRequested, setExportRequested] = useState(false)
  const [confirmingDelete, setConfirmingDelete] = useState(false)
  const [deleted, setDeleted] = useState(false)

  const requestExport = () => {
    exportData.mutate(undefined, {
      onSuccess: () => { setExportRequested(true); setTimeout(() => setExportRequested(false), 3000) },
    })
  }

  const confirmDelete = () => {
    requestDeletion.mutate(undefined, { onSuccess: () => setDeleted(true) })
  }

  if (deleted) {
    return (
      <Box flex={1} backgroundColor="bg" alignItems="center" justifyContent="center" gap={3} paddingHorizontal={5}>
        <Text variant="heading" style={{ textAlign: 'center' }}>Account scheduled for deletion</Text>
        <Text variant="body" color="textMuted" style={{ textAlign: 'center' }}>
          Your account will be permanently deleted in 30 days. Log back in any time before then to cancel.
        </Text>
        <Button size={3} onPress={() => router.push('/settings')}>Back to Settings</Button>
      </Box>
    )
  }

  return (
    <Box flex={1} backgroundColor="bg">
      <Box flexDirection="row" alignItems="center" gap={3} paddingHorizontal={5} paddingVertical={3}>
        <IconButton name="arrowLeft" accessibilityLabel="Back" variant="ghost" color="neutral" onPress={() => router.back()} />
        <Text variant="heading">Data & Legal</Text>
      </Box>

      <Box paddingHorizontal={5} gap={5}>
        <Box>
          {LEGAL_LINKS.map((label) => (
            <Pressable key={label} onPress={() => Alert.alert(label, 'This document exists in Figma but was not built out yet.')}>
              <Box flexDirection="row" alignItems="center" justifyContent="space-between" paddingVertical={3} borderBottomWidth={1} style={{ borderColor: 'rgba(0,0,0,0.08)' }}>
                <Text variant="bodyStrong">{label}</Text>
                <Icon name="chevronRight" size="sm" color="textSubtle" />
              </Box>
            </Pressable>
          ))}
        </Box>

        <Box gap={3}>
          <Text variant="title">Your Data</Text>
          <Text variant="body" color="textMuted">Download a copy of everything you&apos;ve posted and shared on Hatch.</Text>
          <Button size={3} variant="soft" color="neutral" disabled={exportData.isPending} onPress={requestExport}>
            {exportRequested ? 'Export requested — check your email' : exportData.isPending ? 'Requesting…' : 'Request Data Export'}
          </Button>
        </Box>

        <Box height={1} backgroundColor="border" />

        <Box gap={3}>
          <Text variant="title" color="dangerText">Delete Account</Text>
          <Text variant="body" color="textMuted">This permanently deletes your profile, posts, and connections after a 30-day grace period.</Text>
          {confirmingDelete ? (
            <Box flexDirection="row" gap={3}>
              <Box flex={1}><Button size={3} variant="soft" color="neutral" onPress={() => setConfirmingDelete(false)}>Cancel</Button></Box>
              <Box flex={1}><Button size={3} color="error" disabled={requestDeletion.isPending} onPress={confirmDelete}>Confirm Delete</Button></Box>
            </Box>
          ) : (
            <Button size={3} color="error" variant="soft" onPress={() => setConfirmingDelete(true)}>Delete Account</Button>
          )}
        </Box>
      </Box>
    </Box>
  )
}
