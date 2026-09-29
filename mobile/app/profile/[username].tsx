import { useLocalSearchParams } from 'expo-router'
import ProfileScreen from '../../src/features/profile/ProfileScreen'

export default function ProfileByUsernameRoute() {
  const { username } = useLocalSearchParams<{ username: string }>()
  return <ProfileScreen usernameParam={username} />
}
