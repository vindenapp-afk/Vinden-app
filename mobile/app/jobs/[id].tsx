import { useLocalSearchParams } from 'expo-router'
import JobDetailScreen from '../../src/features/jobs/JobDetailScreen'

export default function JobDetailRoute() {
  const { id } = useLocalSearchParams<{ id: string }>()
  return <JobDetailScreen id={id} />
}
