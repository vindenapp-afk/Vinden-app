import { useLocalSearchParams } from 'expo-router'
import InterviewsScreen from '../../../../../../../src/features/company/InterviewsScreen'

export default function InterviewsRoute() {
  const { id, jobId } = useLocalSearchParams<{ id: string; jobId: string }>()
  return <InterviewsScreen companyId={id} jobId={jobId} />
}
