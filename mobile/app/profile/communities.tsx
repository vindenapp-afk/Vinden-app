import { Image, Pressable, ScrollView, View } from "react-native";
import { router } from "expo-router";
import { QueryBoundary } from "../../src/components/QueryBoundary";
import { useMyCommunities } from "../../src/services/communities.hooks";
import {
  C,
  Header,
  Label,
  Copy,
  RecordLogo,
} from "../../src/features/profile/profileUi";
function List() {
  const { data } = useMyCommunities();
  return (
    <ScrollView
      contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: 32 }}
    >
      {data.map((c: any) => (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={"Open " + c.name}
          key={c.id}
          onPress={() => router.push(("/community/" + c.id) as any)}
          style={{
            borderWidth: 1,
            borderColor: C.line,
            borderRadius: 20,
            overflow: "hidden",
          }}
        >
          <View style={{ height: 96, backgroundColor: c.coverColor }}>
            {c.coverUrl ? (
              <Image
                source={{ uri: c.coverUrl }}
                style={{ width: "100%", height: 96 }}
              />
            ) : null}
          </View>
          <View style={{ padding: 16, gap: 12 }}>
            <RecordLogo name={c.name} url={c.profileUrl ?? undefined} />
            <Label size={20}>{c.name}</Label>
            <Copy>{c.description}</Copy>
            <Copy muted>{c.memberCountLabel}</Copy>
          </View>
        </Pressable>
      ))}
      {!data.length ? <Copy muted>No communities joined yet.</Copy> : null}
    </ScrollView>
  );
}
export default function ProfileCommunities() {
  return (
    <View style={{ flex: 1, backgroundColor: "white" }}>
      <Header title="Your Communities" fallback="/profile" />
      <QueryBoundary>
        <List />
      </QueryBoundary>
    </View>
  );
}
