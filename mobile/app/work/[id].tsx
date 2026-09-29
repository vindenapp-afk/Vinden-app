import { useLocalSearchParams } from 'expo-router'
import WorkDetailScreen from '../../src/features/work/WorkDetailScreen'

export default function WorkDetailRoute() {
  const { id } = useLocalSearchParams<{ id: string }>()
  return <WorkDetailScreen id={id} />
}
