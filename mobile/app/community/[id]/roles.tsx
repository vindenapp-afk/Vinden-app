import { useLocalSearchParams } from "expo-router";
import { CommunityRolesScreen } from "../../../src/features/communities/CommunityMembersScreen";
export default function Screen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <CommunityRolesScreen id={id} />;
}
