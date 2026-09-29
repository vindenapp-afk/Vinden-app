import { useLocalSearchParams } from 'expo-router'
import JobViewScreen from '../../../../../../src/features/company/JobViewScreen'

export default function JobViewRoute() {
  const { id, jobId } = useLocalSearchParams<{ id: string; jobId: string }>()
  return <JobViewScreen companyId={id} jobId={jobId} />
}
