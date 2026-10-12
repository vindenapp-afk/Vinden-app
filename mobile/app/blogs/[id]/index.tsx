import { useLocalSearchParams } from "expo-router";
import BlogReaderScreen from "../../../src/features/home/BlogReaderScreen";
export default function BlogRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <BlogReaderScreen id={id} />;
}
