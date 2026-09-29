import { useLocalSearchParams } from 'expo-router'
import CommentsScreen from '../../../src/features/home/CommentsScreen'

export default function CommentsRoute() {
  const { id } = useLocalSearchParams<{ id: string }>()
  return <CommentsScreen id={id} />
}
