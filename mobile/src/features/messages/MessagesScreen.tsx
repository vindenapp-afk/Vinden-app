import { useMemo, useState } from "react";
import { FlatList, Pressable, View } from "react-native";
import { router } from "expo-router";
import { Text } from "@hatch/ui";
import { QueryBoundary } from "../../components/QueryBoundary";
import {
  useConversations,
  useUnreadCounts,
} from "../../services/messages.hooks";
import { useSocketEvent } from "../../realtime/SocketProvider";
import {
  Header,
  GlyphButton,
  SearchField,
  Label,
  C,
} from "../communities/communityUi";
import { CircleAvatar } from "../home/homeUi";
import { FIcon } from "../../components/FIcon";
function Inbox({ query }: { query: string }) {
  const { data } = useConversations(useSocketEvent);
  const { data: counts } = useUnreadCounts(useSocketEvent) as { data: any };
  const rows = useMemo(() => {
    const byId = counts?.byConversation ?? {};
    return data.conversations
      .map((c: any) => ({ ...c, unread: byId[c.id] ?? c.unread }))
      .filter((c: any) =>
        c.name.toLowerCase().includes(query.trim().toLowerCase()),
      );
  }, [data.conversations, counts, query]);
  return (
    <FlatList
      data={rows}
      keyExtractor={(c: any) => c.id}
      contentContainerStyle={{ paddingBottom: 24 }}
      ListEmptyComponent={
        <Text
          style={{
            padding: 32,
            textAlign: "center",
            fontSize: 14,
            color: C.muted,
          }}
        >
          {query.trim() ? "No conversations found." : "No conversations yet."}
        </Text>
      }
      renderItem={({ item: c }) => (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={"Open conversation " + c.name}
          onPress={() => router.push(("/messages/" + c.id) as any)}
          style={{
            paddingHorizontal: 16,
            paddingVertical: 16,
            minHeight: 80,
            borderBottomWidth: 1,
            borderBottomColor: C.line,
            flexDirection: "row",
            gap: 12,
            alignItems: "center",
          }}
        >
          <CircleAvatar uri={c.avatarUrl} name={c.name} size={48} />
          <View style={{ flex: 1, minWidth: 0, gap: 5 }}>
            <View
              style={{ flexDirection: "row", gap: 8, alignItems: "center" }}
            >
              <View style={{ flex: 1, minWidth: 0 }}>
                <Label size={16} numberOfLines={1}>
                  {c.name}
                </Label>
              </View>
              <Text style={{ fontSize: 12, color: C.muted }}>{c.time}</Text>
            </View>
            <View
              style={{ flexDirection: "row", gap: 8, alignItems: "center" }}
            >
              <Text
                numberOfLines={1}
                style={{
                  flex: 1,
                  minWidth: 0,
                  fontSize: 14,
                  lineHeight: 20,
                  color: c.unread ? C.dark : C.muted,
                }}
              >
                {c.lastMessage}
              </Text>
              {c.unread > 0 ? (
                <View
                  style={{
                    minWidth: 20,
                    height: 20,
                    paddingHorizontal: 5,
                    borderRadius: 12,
                    backgroundColor: C.blue,
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <Text style={{ fontSize: 12, color: "white" }}>
                    {c.unread > 999 ? "999+" : c.unread}
                  </Text>
                </View>
              ) : null}
              {c.muted ? <FIcon name="bell" size={16} color={C.muted} /> : null}
            </View>
          </View>
        </Pressable>
      )}
    />
  );
}
export default function MessagesScreen() {
  const [searching, setSearching] = useState(false),
    [query, setQuery] = useState("");
  return (
    <View style={{ flex: 1, backgroundColor: "white" }}>
      <Header
        title="Messages"
        fallback="/(tabs)/home"
        right={
          <GlyphButton
            name={searching ? "close" : "search"}
            label="Search messages"
            onPress={() => {
              setSearching(!searching);
              setQuery("");
            }}
          />
        }
      />
      {searching ? (
        <View style={{ padding: 16 }}>
          <SearchField
            label="Search conversations"
            value={query}
            onChangeText={setQuery}
          />
        </View>
      ) : null}
      <QueryBoundary>
        <Inbox query={query} />
      </QueryBoundary>
    </View>
  );
}
