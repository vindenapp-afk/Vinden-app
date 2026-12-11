import { ScrollView } from 'react-native'
import { router } from 'expo-router'
import { Box, Text, IconButton, Button } from '../../ui'
import { QueryBoundary } from '../../components/QueryBoundary'
import { useSharedEvidence } from '../../services/evidence.hooks'
import EvidencePackage from './EvidencePackage'

function Body({ applicationId }: { applicationId: string }) {
  const { data } = useSharedEvidence(applicationId)
  return <EvidencePackage evidence={data} title="What you shared" viewer="candidate" />
}

/**
 * The candidate's own copy of the evidence an application sent to the company.
 * Port of apps/web/src/features/jobs/SharedEvidenceScreen.jsx.
 */
export default function SharedEvidenceScreen({ applicationId }: { applicationId: string }) {
  return (
    <Box flex={1} backgroundColor="bg">
      <Box flexDirection="row" alignItems="center" gap={3} paddingHorizontal={5} paddingVertical={3}>
        <IconButton
          name="arrowLeft"
          accessibilityLabel="Back"
          variant="ghost"
          color="neutral"
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)/jobs' as any))}
        />
        <Text variant="heading">Shared evidence</Text>
      </Box>
      <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 48 }}>
        <QueryBoundary
          key={applicationId}
          fallback={(_err, retry) => (
            <Box gap={3} alignItems="flex-start">
              <Text variant="body" color="textMuted">Could not load the shared evidence.</Text>
              <Button variant="soft" color="neutral" onPress={retry}>Try again</Button>
            </Box>
          )}
        >
          <Body applicationId={applicationId} />
        </QueryBoundary>
      </ScrollView>
    </Box>
  )
}
