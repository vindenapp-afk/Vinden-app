import { useLocalSearchParams } from "expo-router";
import { CommunityInviteScreen } from "../../../src/features/communities/CommunityMembersScreen";
export default function Screen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <CommunityInviteScreen id={id} />;
}
