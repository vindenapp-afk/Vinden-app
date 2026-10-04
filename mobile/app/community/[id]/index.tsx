import { useLocalSearchParams } from "expo-router";
import CommunityDetailScreen from "../../../src/features/communities/CommunityDetailScreen";

export default function CommunityDetailRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <CommunityDetailScreen id={id} />;
}
