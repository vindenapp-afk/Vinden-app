import { useLocalSearchParams } from 'expo-router'
import JobDashboardScreen from '../../../../src/features/company/JobDashboardScreen'

export default function JobDashboardRoute() {
  const { id } = useLocalSearchParams<{ id: string }>()
  return <JobDashboardScreen companyId={id} />
}
