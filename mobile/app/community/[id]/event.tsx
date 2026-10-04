import { useLocalSearchParams } from "expo-router";
import CommunityEventScreen from "../../../src/features/communities/CommunityEventScreen";
export default function Screen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <CommunityEventScreen id={id} />;
}
