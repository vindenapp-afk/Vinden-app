import { useLocalSearchParams } from 'expo-router'
import SharedEvidenceScreen from '../../../../src/features/evidence/SharedEvidenceScreen'

export default function SharedEvidenceRoute() {
  const { applicationId } = useLocalSearchParams<{ applicationId: string }>()
  return <SharedEvidenceScreen applicationId={applicationId} />
}
