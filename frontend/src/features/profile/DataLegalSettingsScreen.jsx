import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Flex, Text, Heading, IconButton, Button, Separator, Callout } from '@radix-ui/themes'
import { ArrowLeftIcon, ChevronRightIcon, ExclamationTriangleIcon } from '@radix-ui/react-icons'
import PhoneShell from '../../components/PhoneShell.jsx'
import { resetPersistedState } from '../../hooks/usePersistedState.js'
import { useAccountLifecycle } from '../../services/settings.hooks.js'

const LEGAL_LINKS = [
  { label: 'Terms of Service', path: '/settings/data-legal/terms' },
  { label: 'Privacy Policy', path: '/settings/data-legal/privacy' },
  { label: 'Community Guidelines', path: '/settings/data-legal/guidelines' },
]

export default function DataLegalSettingsScreen() {
  const navigate = useNavigate()
  const { exportData, requestDeletion } = useAccountLifecycle()
  const [exportRequested, setExportRequested] = useState(false)
  const [confirmingReset, setConfirmingReset] = useState(false)
  const [confirmingDelete, setConfirmingDelete] = useState(false)
  const [deleted, setDeleted] = useState(false)

  const requestExport = () => {
    exportData.mutate(undefined, {
      onSuccess: () => {
        setExportRequested(true)
        setTimeout(() => setExportRequested(false), 3000)
      },
    })
  }

  const confirmDelete = () => {
    requestDeletion.mutate(undefined, { onSuccess: () => setDeleted(true) })
  }

  if (deleted) {
    return (
      <PhoneShell>
        <Flex direction="column" align="center" justify="center" style={{ flex: 1 }} gap="3" px="5">
          <Heading size="6" align="center">Account scheduled for deletion</Heading>
          <Text size="2" color="gray" align="center">
            Your account will be permanently deleted in 30 days. Log back in any time before then to cancel.
          </Text>
          <Button size="3" mt="2" onClick={() => navigate('/settings')}>Back to Settings</Button>
        </Flex>
      </PhoneShell>
    )
  }

  return (
    <PhoneShell>
      <Flex direction="column" pb="6">
        <Flex align="center" gap="3" px="5" py="3" flexShrink="0">
          <IconButton variant="ghost" color="gray" onClick={() => navigate(-1)} aria-label="Back">
            <ArrowLeftIcon width="20" height="20" />
          </IconButton>
          <Heading size="5">Data & Legal</Heading>
        </Flex>

        <Flex direction="column" px="5" gap="5">
          <Flex direction="column">
            {LEGAL_LINKS.map(({ label, path }) => (
              <Flex
                key={label}
                align="center"
                justify="between"
                py="3"
                className="tap-target"
                onClick={() => navigate(path)}
                style={{ borderBottom: '1px solid var(--gray-4)' }}
              >
                <Text size="2" weight="medium">{label}</Text>
                <ChevronRightIcon style={{ color: 'var(--gray-8)' }} />
              </Flex>
            ))}
          </Flex>

          <Flex direction="column" gap="3">
            <Heading size="4">Your Data</Heading>
            <Text size="2" color="gray">Download a copy of everything you&apos;ve posted and shared on Hatch.</Text>
            <Button size="3" variant="soft" disabled={exportData.isPending} onClick={requestExport}>
              {exportRequested ? 'Export requested — check your email' : exportData.isPending ? 'Requesting…' : 'Request Data Export'}
            </Button>
          </Flex>

          <Separator size="4" my="1" />

          <Flex direction="column" gap="3">
            <Heading size="4">Clear local data</Heading>
            <Text size="2" color="gray">
              Clears browser-only state (draft posts, filters, remembered tabs) and signs you out.
              Your account and server data are not affected.
            </Text>
            {confirmingReset ? (
              <Flex gap="3">
                <Button size="3" variant="soft" color="gray" style={{ flex: 1 }} onClick={() => setConfirmingReset(false)}>
                  Cancel
                </Button>
                <Button size="3" color="red" style={{ flex: 1 }} onClick={resetPersistedState}>
                  Confirm Reset
                </Button>
              </Flex>
            ) : (
              <Button size="3" variant="soft" color="gray" onClick={() => setConfirmingReset(true)}>
                Clear Local Data
              </Button>
            )}
          </Flex>

          <Separator size="4" my="1" />

          <Flex direction="column" gap="3">
            <Heading size="4" color="red">Delete Account</Heading>
            <Text size="2" color="gray">This permanently deletes your profile, posts, and connections after a 30-day grace period.</Text>
            {confirmingDelete && (
              <Callout.Root color="red" size="1">
                <Callout.Icon>
                  <ExclamationTriangleIcon />
                </Callout.Icon>
                <Callout.Text>This can&apos;t be undone after the grace period ends. Are you sure?</Callout.Text>
              </Callout.Root>
            )}
            {confirmingDelete ? (
              <Flex gap="3">
                <Button size="3" variant="soft" style={{ flex: 1 }} onClick={() => setConfirmingDelete(false)}>Cancel</Button>
                <Button size="3" color="red" style={{ flex: 1 }} disabled={requestDeletion.isPending} onClick={confirmDelete}>Confirm Delete</Button>
              </Flex>
            ) : (
              <Button size="3" color="red" variant="soft" onClick={() => setConfirmingDelete(true)}>Delete Account</Button>
            )}
          </Flex>
        </Flex>
      </Flex>
    </PhoneShell>
  )
}
