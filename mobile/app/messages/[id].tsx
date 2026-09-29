import { useLocalSearchParams } from 'expo-router'
import ConversationScreen from '../../src/features/messages/ConversationScreen'

export default function ConversationRoute() {
  const { id } = useLocalSearchParams<{ id: string }>()
  return <ConversationScreen id={id} />
}
