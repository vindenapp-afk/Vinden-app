import { useLocalSearchParams } from 'expo-router'
import PostDetailScreen from '../../../src/features/home/PostDetailScreen'

export default function PostDetailRoute() {
  const { id } = useLocalSearchParams<{ id: string }>()
  return <PostDetailScreen id={id} />
}
