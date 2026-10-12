import { useLocalSearchParams } from "expo-router";
import BlogComposerScreen from "../../../src/features/home/BlogComposerScreen";
export default function EditBlogRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <BlogComposerScreen id={id} />;
}
