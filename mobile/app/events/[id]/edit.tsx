import { View } from "react-native";
import { Text } from "@hatch/ui";
import { useLocalSearchParams } from "expo-router";
import { QueryBoundary } from "../../../src/components/QueryBoundary";
import { useEvent } from "../../../src/services/events.hooks";
import CommunityEventScreen from "../../../src/features/communities/CommunityEventScreen";
import { Header } from "../../../src/features/communities/communityUi";
function EditEvent({ id }: { id: string }) {
  const { data: event } = useEvent(id);
  return event.canEdit ? (
    <CommunityEventScreen initial={event} />
  ) : (
    <View>
      <Header title="Edit Event" />
      <Text style={{ padding: 16 }}>
        Only the event host or a community admin can edit this event.
      </Text>
    </View>
  );
}
export default function EditEventRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <QueryBoundary>
      <EditEvent id={id} />
    </QueryBoundary>
  );
}
