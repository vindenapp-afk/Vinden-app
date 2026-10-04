import { useLocalSearchParams } from "expo-router";
import { ProfilePostsScreen } from "../../../src/features/profile/ProfileScreen";
export default function ProfilePostsRoute() {
  const { username, type } = useLocalSearchParams<{
    username: string;
    type?: string;
  }>();
  return <ProfilePostsScreen username={username} type={type} />;
}
