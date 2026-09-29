import { useLocalSearchParams } from 'expo-router'
import ApplicantsListScreen from '../../../../../../../src/features/company/ApplicantsListScreen'

export default function ApplicantsListRoute() {
  const { id, jobId } = useLocalSearchParams<{ id: string; jobId: string }>()
  return <ApplicantsListScreen companyId={id} jobId={jobId} />
}
