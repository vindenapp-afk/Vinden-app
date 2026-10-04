import { useLocalSearchParams } from "expo-router";
import { EditCommunityScreen } from "../../../src/features/communities/NewCommunityScreen";
export default function Screen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <EditCommunityScreen id={id} />;
}
