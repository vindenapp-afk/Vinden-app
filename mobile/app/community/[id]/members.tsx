import { useLocalSearchParams } from "expo-router";
import CommunityMembersScreen from "../../../src/features/communities/CommunityMembersScreen";

export default function CommunityMembersRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <CommunityMembersScreen id={id} />;
}
