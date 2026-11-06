import { useState } from "react";
import { FlatList, Pressable, ScrollView, View } from "react-native";
import { router } from "expo-router";
import { Text } from "@hatch/ui";
import { QueryBoundary } from "../../components/QueryBoundary";
import { BottomSheet } from "../../components/BottomSheet";
import {
  useNotificationList,
  useMarkNotificationsRead,
} from "../../services/notifications.hooks";
import {
  NOTIF_CATEGORIES,
  DATE_PRESETS,
  notificationRoute,
} from "../../services/notifications";
import { useSocketEvent } from "../../realtime/SocketProvider";
import {
  Header,
  GlyphButton,
  Label,
  Pill,
  Notice,
  C,
} from "../communities/communityUi";
const tabs = [{ key: "all", label: "All" }, ...NOTIF_CATEGORIES];
function List({
  category,
  datePreset,
}: {
  category: string;
  datePreset: string;
}) {
  const { data, hasNextPage, fetchNextPage, isFetchingNextPage } =
    useNotificationList(
      { category: category === "all" ? undefined : category, datePreset },
      useSocketEvent,
    );
  const mark = useMarkNotificationsRead(),
    [selected, setSelected] = useState<any>(null),
    [error, setError] = useState("");
  return (
    <View style={{ flex: 1 }}>
      <Notice message={error} error />
      <FlatList
        data={data.notifications}
        keyExtractor={(n: any) => n.id}
        contentContainerStyle={{ paddingBottom: 24 }}
        ListEmptyComponent={
          <Text
            style={{
              padding: 32,
              fontSize: 14,
              color: C.muted,
              textAlign: "center",
            }}
          >
            Nothing here yet.
          </Text>
        }
        renderItem={({ item: n }) => (
          <View
            style={{
              padding: 16,
              borderBottomWidth: 1,
              borderBottomColor: C.line,
              flexDirection: "row",
              gap: 12,
              backgroundColor: n.read ? "white" : "#fafbff",
            }}
          >
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={n.title || "Open notification"}
              style={{ flex: 1, minWidth: 0, gap: 4 }}
              onPress={() => {
                if (!n.read)
                  mark.mutate(n.id, {
                    onError: (e: any) => setError(e.message),
                  });
                const route = notificationRoute(n);
                if (route) router.push(route as any);
              }}
            >
              <Text style={{ fontSize: 14, lineHeight: 21, color: C.dark }}>
                {n.segments.map((s: any) => s.text).join("")}
              </Text>
              <Text style={{ fontSize: 12, lineHeight: 18, color: C.muted }}>
                {n.time}
              </Text>
            </Pressable>
            <GlyphButton
              name="dots"
              label="Notification options"
              onPress={() => {
                setSelected(n);
                setError("");
              }}
            />
          </View>
        )}
        ListFooterComponent={
          hasNextPage ? (
            <View style={{ padding: 16 }}>
              <Pill
                label={isFetchingNextPage ? "Loading…" : "Load more"}
                tone="gray"
                disabled={isFetchingNextPage}
                onPress={() => fetchNextPage()}
              />
            </View>
          ) : undefined
        }
      />
      <BottomSheet visible={!!selected} onClose={() => setSelected(null)}>
        <View style={{ padding: 20, gap: 16 }}>
          <Label size={20}>Notification options</Label>
          <Pill
            label={mark.isPending ? "Updating…" : "Mark as read"}
            disabled={mark.isPending || selected?.read}
            onPress={() =>
              mark.mutate(selected.id, {
                onSuccess: () => setSelected(null),
                onError: (e: any) => setError(e.message),
              })
            }
          />
          <Notice message={error} error />
          <Pill label="Cancel" tone="gray" onPress={() => setSelected(null)} />
        </View>
      </BottomSheet>
    </View>
  );
}
export default function NotificationsScreen() {
  const [tab, setTab] = useState("all"),
    [date, setDate] = useState("all"),
    [filter, setFilter] = useState(false);
  return (
    <View style={{ flex: 1, backgroundColor: "white" }}>
      <Header
        title="Notifications"
        fallback="/(tabs)/work"
        right={
          <GlyphButton
            name="eventCalendar"
            label="Filter by date"
            onPress={() => setFilter(true)}
            blue={date !== "all"}
          />
        }
      />
      <View
        style={{ height: 40, borderBottomWidth: 1, borderBottomColor: C.line }}
      >
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ paddingHorizontal: 16, gap: 18 }}
        >
          {tabs.map((t) => (
            <Pressable
              key={t.key}
              accessibilityRole="button"
              accessibilityLabel={t.label + " notifications"}
              onPress={() => setTab(t.key)}
              style={{
                justifyContent: "center",
                borderBottomWidth: 2,
                borderBottomColor: tab === t.key ? C.blue : "transparent",
              }}
            >
              <Text
                style={{
                  fontSize: 14,
                  fontFamily: "Graphik-Medium",
                  color: tab === t.key ? C.blue : C.muted,
                }}
              >
                {t.label}
              </Text>
            </Pressable>
          ))}
        </ScrollView>
      </View>
      {date !== "all" ? (
        <Text style={{ padding: 12, fontSize: 12, color: C.muted }}>
          Showing: {DATE_PRESETS.find((p) => p.key === date)?.label}
        </Text>
      ) : null}
      <QueryBoundary key={tab + "-" + date}>
        <List category={tab} datePreset={date} />
      </QueryBoundary>
      <BottomSheet visible={filter} onClose={() => setFilter(false)}>
        <View style={{ padding: 20, gap: 16 }}>
          <Label size={20}>Filter by date</Label>
          {DATE_PRESETS.map((p) => (
            <Pill
              key={p.key}
              label={p.label}
              tone={date === p.key ? "blue" : "gray"}
              onPress={() => {
                setDate(p.key);
                setFilter(false);
              }}
            />
          ))}
        </View>
      </BottomSheet>
    </View>
  );
}
