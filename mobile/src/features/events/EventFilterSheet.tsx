import { useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { Text } from "@hatch/ui";
import { BottomSheet } from "../../components/BottomSheet";
import { useJoinedCommunitiesList } from "../../services/communities.hooks";
import {
  EVENT_CATEGORIES,
  EVENT_CATEGORY_LABELS,
  EVENT_TYPES,
  EVENT_TYPE_LABELS,
} from "../../services/events";
import {
  C,
  Chips,
  Label,
  Notice,
  Pill,
  SearchField,
} from "../communities/communityUi";
import { CircleAvatar } from "../home/homeUi";
export type EventFilters = {
  category?: string;
  eventType?: string;
  priceType?: string;
  communityId?: string;
};
export function EventFilterSheet({
  value,
  onClose,
  onApply,
}: {
  value: EventFilters;
  onClose: () => void;
  onApply: (value: EventFilters) => void;
}) {
  const [draft, setDraft] = useState(value);
  const [tab, setTab] = useState<keyof EventFilters>("category");
  const [search, setSearch] = useState("");
  const communities = useJoinedCommunitiesList();
  const set = (key: keyof EventFilters, selected: string) =>
    setDraft((d) => ({
      ...d,
      [key]: d[key] === selected || selected === "all" ? undefined : selected,
    }));
  const changed = Object.keys({ ...draft, ...value }).some(
    (k) => draft[k as keyof EventFilters] !== value[k as keyof EventFilters],
  );
  return (
    <BottomSheet visible onClose={onClose} bottomPad={32}>
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 12,
          padding: 16,
          paddingTop: 24,
        }}
      >
        <View style={{ flex: 1 }}>
          <Label size={20}>Filter by</Label>
        </View>
        <Pill label="Reset" tone="gray" onPress={() => setDraft({})} />
        <Pill
          label="Apply"
          disabled={!changed}
          onPress={() => onApply(draft)}
        />
      </View>
      <View
        style={{
          flexDirection: "row",
          borderBottomWidth: 1,
          borderBottomColor: C.line,
          paddingHorizontal: 16,
          gap: 16,
        }}
      >
        {(
          [
            { key: "category", label: "Category" },
            { key: "eventType", label: "Event type" },
            { key: "priceType", label: "Price" },
            { key: "communityId", label: "Community" },
          ] as const
        ).map((t) => (
          <Pressable
            key={t.key}
            accessibilityRole="button"
            accessibilityLabel={"Filter " + t.label}
            onPress={() => setTab(t.key)}
            style={{
              paddingVertical: 12,
              borderBottomWidth: 1,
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
      </View>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        style={{ maxHeight: 390 }}
        contentContainerStyle={{
          padding: 16,
          gap: 16,
          minHeight: tab === "communityId" ? 220 : 100,
        }}
      >
        {tab === "category" ? (
          <Chips
            options={EVENT_CATEGORIES.map((key) => ({
              key,
              label: EVENT_CATEGORY_LABELS[key],
            }))}
            selected={draft.category ? [draft.category] : []}
            onSelect={(key) => set("category", key)}
          />
        ) : null}
        {tab === "eventType" ? (
          <Chips
            options={EVENT_TYPES.map((key) => ({
              key,
              label: EVENT_TYPE_LABELS[key],
            }))}
            selected={draft.eventType ? [draft.eventType] : []}
            onSelect={(key) => set("eventType", key)}
          />
        ) : null}
        {tab === "priceType" ? (
          <Chips
            options={[
              { key: "all", label: "All" },
              { key: "paid", label: "Paid" },
              { key: "free", label: "Free" },
            ]}
            selected={[draft.priceType || "all"]}
            onSelect={(key) => set("priceType", key)}
          />
        ) : null}
        {tab === "communityId" ? (
          <>
            <SearchField
              value={search}
              onChangeText={setSearch}
              label="Search communities"
            />
            {communities.isPending ? (
              <Text>Loading communities…</Text>
            ) : communities.isError ? (
              <>
                <Notice message="Could not load communities." error />
                <Pill label="Try again" onPress={() => communities.refetch()} />
              </>
            ) : (
              (communities.data || [])
                .filter((c: any) =>
                  c.name.toLowerCase().includes(search.toLowerCase()),
                )
                .map((c: any) => (
                  <Pressable
                    key={c.id}
                    accessibilityRole="checkbox"
                    accessibilityLabel={c.name}
                    accessibilityState={{ checked: draft.communityId === c.id }}
                    onPress={() => set("communityId", c.id)}
                    style={{
                      flexDirection: "row",
                      gap: 12,
                      alignItems: "center",
                      paddingVertical: 8,
                    }}
                  >
                    <CircleAvatar uri={c.profileUrl} name={c.name} size={40} />
                    <View style={{ flex: 1 }}>
                      <Label>{c.name}</Label>
                      <Text
                        numberOfLines={1}
                        style={{ fontSize: 14, color: C.muted }}
                      >
                        {c.description}
                      </Text>
                    </View>
                    <View
                      style={{
                        width: 20,
                        height: 20,
                        borderRadius: 4,
                        borderWidth: 1,
                        borderColor:
                          draft.communityId === c.id ? C.blue : C.line,
                        backgroundColor:
                          draft.communityId === c.id ? C.blue : "#fff",
                      }}
                    >
                      <Text style={{ textAlign: "center", color: "#fff" }}>
                        {draft.communityId === c.id ? "✓" : ""}
                      </Text>
                    </View>
                  </Pressable>
                ))
            )}
            {communities.data?.length === 0 ? (
              <Text style={{ color: C.muted }}>
                Join a community to filter its events here.
              </Text>
            ) : null}
          </>
        ) : null}
      </ScrollView>
    </BottomSheet>
  );
}
