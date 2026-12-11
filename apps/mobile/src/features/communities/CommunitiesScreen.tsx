import { useMemo, useState } from "react";
import { Pressable, FlatList, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { router } from "expo-router";
import { Text } from "../../ui";
import { QueryBoundary } from "../../components/QueryBoundary";
import { FIcon } from "../../components/FIcon";
import {
  useCommunityLists,
  useToggleMembership,
} from "../../services/communities.hooks";
import {
  C,
  CommunityArt,
  CommunityAvatar,
  Label,
  Notice,
  Pill,
  SearchField,
} from "./communityUi";
function CommunitiesView() {
  const insets = useSafeAreaInsets();
  const [tab, setTab] = useState<"joined" | "discover">("joined");
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState("");
  const { mine, recommended } = useCommunityLists();
  const toggle = useToggleMembership();
  const [message, setMessage] = useState("");
  const ids = useMemo(() => new Set(mine.map((c: any) => c.id)), [mine]);
  const base = useMemo(
    () =>
      tab === "joined" && mine.length
        ? mine
        : recommended.filter((c: any) => !ids.has(c.id)),
    [tab, mine, recommended, ids],
  );
  const normalizedQuery = query.trim().toLowerCase();
  const rows = useMemo(
    () =>
      base.filter((c: any) => c.name.toLowerCase().includes(normalizedQuery)),
    [base, normalizedQuery],
  );
  return (
    <View style={{ flex: 1, paddingTop: insets.top, backgroundColor: "#fff" }}>
      <View
        style={{
          minHeight: 41,
          paddingHorizontal: 16,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          borderBottomWidth: 1,
          borderBottomColor: C.line,
          gap: 8,
        }}
      >
        <View style={{ flexDirection: "row", gap: 16 }}>
          {mine.length ? (
            (["joined", "discover"] as const).map((t) => (
              <Pressable
                key={t}
                accessibilityRole="button"
                onPress={() => setTab(t)}
                style={{
                  height: 41,
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 4,
                  borderBottomWidth: 1,
                  borderBottomColor: tab === t ? C.blue : "transparent",
                }}
              >
                <FIcon
                  name={t === "joined" ? "people" : "audience"}
                  size={18}
                  color={tab === t ? C.blue : C.muted}
                />
                <Text
                  style={{
                    fontSize: 14,
                    fontFamily: "Graphik-Medium",
                    color: tab === t ? C.blue : C.muted,
                  }}
                >
                  {t === "joined" ? "Joined" : "Discover"}
                </Text>
              </Pressable>
            ))
          ) : (
            <Label>Join Communities</Label>
          )}
        </View>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
          <Pressable
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel="Search communities"
            onPress={() => setSearchOpen(!searchOpen)}
          >
            <FIcon name="search" size={24} color={C.dark} />
          </Pressable>
          <Pill label="+ New" onPress={() => router.push("/community/new")} />
        </View>
      </View>
      {searchOpen ? (
        <View style={{ padding: 16 }}>
          <SearchField
            value={query}
            onChangeText={setQuery}
            label="Search communities"
          />
        </View>
      ) : null}
      <FlatList
        data={rows}
        keyExtractor={(item: any) => item.id}
        initialNumToRender={5}
        maxToRenderPerBatch={6}
        windowSize={7}
        contentContainerStyle={{ padding: 16, gap: 14 }}
        ListHeaderComponent={
          <>
            {toggle.error ? (
              <Notice message={toggle.error.message} error />
            ) : null}
            {message ? <Notice message={message} /> : null}
          </>
        }
        ListEmptyComponent={
          <Notice
            message={
              query
                ? "No matching communities."
                : "No communities to discover yet."
            }
          />
        }
        renderItem={({ item: c }) => {
          const joined = ids.has(c.id);
          const pending = toggle.isPending && toggle.variables?.id === c.id;
          return (
            <View
              key={c.id}
              style={{
                borderWidth: 1,
                borderColor: c.coverColor + "55",
                borderRadius: 6,
                overflow: "hidden",
              }}
            >
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={"Open " + c.name}
                onPress={() => router.push(`/community/${c.id}`)}
              >
                <CommunityArt community={c} />
                <View
                  style={{
                    paddingHorizontal: 16,
                    paddingBottom: 16,
                    marginTop: c.coverUrl ? -32 : 0,
                  }}
                >
                  {c.coverUrl ? <CommunityAvatar community={c} /> : null}
                  <View style={{ marginTop: 12, gap: 6 }}>
                    <Label size={20}>{c.name}</Label>
                    <Text
                      numberOfLines={3}
                      style={{ fontSize: 14, lineHeight: 18, color: C.dark }}
                    >
                      {c.description}
                    </Text>
                    <View
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 6,
                        marginTop: 10,
                      }}
                    >
                      <FIcon name="connections" size={16} color={C.muted} />
                      <Text style={{ fontSize: 14, color: C.muted }}>
                        {c.memberCountLabel}
                      </Text>
                    </View>
                  </View>
                </View>
              </Pressable>
              {!joined ? (
                <View style={{ paddingHorizontal: 16, paddingBottom: 16 }}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={"Join " + c.name}
                    disabled={pending}
                    onPress={() =>
                      toggle.mutate(
                        { id: c.id, joined: false },
                        {
                          onSuccess: (r: any) =>
                            setMessage(
                              r.status === "requested"
                                ? "Join request sent."
                                : "You joined " + c.name + ".",
                            ),
                        },
                      )
                    }
                    style={{
                      height: 40,
                      borderRadius: 6,
                      backgroundColor: c.coverColor,
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <Text
                      style={{
                        fontSize: 14,
                        fontFamily: "Graphik-Medium",
                        color: "#fff",
                      }}
                    >
                      {pending
                        ? "Joining…"
                        : c.visibility === "private"
                          ? "Request to Join"
                          : "Join Community"}
                    </Text>
                  </Pressable>
                </View>
              ) : null}
            </View>
          );
        }}
      />
    </View>
  );
}
export default function CommunitiesScreen() {
  return (
    <QueryBoundary>
      <CommunitiesView />
    </QueryBoundary>
  );
}
