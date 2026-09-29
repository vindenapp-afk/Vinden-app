import { useLocalSearchParams } from 'expo-router'
import NewJobScreen from '../../../../src/features/company/NewJobScreen'

export default function NewJobRoute() {
  const { id } = useLocalSearchParams<{ id: string }>()
  return <NewJobScreen companyId={id} />
}
