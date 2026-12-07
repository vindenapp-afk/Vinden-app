import { useLocalSearchParams } from "expo-router";
import CommunityPanelScreen from "../../../src/features/communities/CommunityPanelScreen";
export default function Screen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <CommunityPanelScreen id={id} />;
}
