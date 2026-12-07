import { useLocalSearchParams } from 'expo-router'
import ApplicantDetailScreen from '../../../../../../../src/features/company/ApplicantDetailScreen'

export default function ApplicantDetailRoute() {
  const { id, jobId, applicationId } = useLocalSearchParams<{ id: string; jobId: string; applicationId: string }>()
  return <ApplicantDetailScreen companyId={id} jobId={jobId} applicationId={applicationId} />
}
