import { useLocalSearchParams } from "expo-router";
import { View } from "react-native";
import { QueryBoundary } from "../../../src/components/QueryBoundary";
import { useAuth } from "../../../src/state/AuthProvider";
import { useWork } from "../../../src/services/works.hooks";
import PortfolioComposerScreen from "../../../src/features/work/PortfolioComposerScreen";
import { Header, Copy } from "../../../src/features/work/workUi";
function Editor({ id }: { id: string }) {
  const { user } = useAuth(),
    { data: work } = useWork(id);
  if (work.authorId !== user?.id)
    return (
      <View>
        <Header title="Edit Work" />
        <Copy>Only the creator can edit this work.</Copy>
      </View>
    );
  return <PortfolioComposerScreen initial={work.raw} />;
}
export default function EditWorkRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <QueryBoundary>
      <Editor id={id} />
    </QueryBoundary>
  );
}
