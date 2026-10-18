import { useState } from "react";
import {
  Pressable,
  ScrollView,
  View,
  useWindowDimensions,
  Platform,
} from "react-native";
import { Text } from "@hatch/ui";
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { QueryBoundary } from "../../components/QueryBoundary";
import { BottomSheet } from "../../components/BottomSheet";
import { FIcon } from "../../components/FIcon";
import { useEventList } from "../../services/events.hooks";
import {
  EVENT_CHIPS,
  EVENT_CHIP_LABELS,
  EVENT_TYPES,
  EVENT_TYPE_LABELS,
} from "../../services/events";
import {
  C,
  Chips,
  GlyphButton,
  Label,
  Pill,
  SearchField,
} from "../communities/communityUi";
import { EmptyEvents, EventCard } from "./eventUi";
import { EventFilterSheet, type EventFilters } from "./EventFilterSheet";
function EventList({
  scope,
  chip,
  filters,
  search,
  section,
  onSection,
}: {
  scope: string;
  chip: string;
  filters: EventFilters;
  search: string;
  section: string;
  onSection: (section: string) => void;
}) {
  const { data, hasNextPage, fetchNextPage, isFetchingNextPage } = useEventList(
    { scope, chip, ...filters },
  );
  const { width: windowWidth } = useWindowDimensions();
  const width =
    Platform.OS === "web" ? Math.min(windowWidth, 393) : windowWidth;
  const [options, setOptions] = useState<any>(null);
  const events = data.events.filter(
    (e: any) =>
      (!search || e.title.toLowerCase().includes(search.toLowerCase())) &&
      (section === "all" || e.section === section),
  );
  const filtered = Object.values(filters).some(Boolean) || !!search;
  const grouped = scope === "discover" && section === "all" && !filtered;
  const card = (e: any, rail = false) => (
    <EventCard
      key={e.id}
      event={e}
      width={rail ? width - 64 : undefined}
      onOptions={setOptions}
    />
  );
  return (
    <>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingBottom: 24 }}
      >
        {grouped && events.length ? (
          ["hatch", "community"].map((group) => {
            const items = events.filter((e: any) => e.section === group);
            return items.length ? (
              <View
                key={group}
                style={{
                  paddingBottom: 16,
                  borderBottomWidth: 1,
                  borderBottomColor: C.line,
                }}
              >
                <View
                  style={{
                    padding: 16,
                    paddingTop: 24,
                    flexDirection: "row",
                    alignItems: "center",
                    justifyContent: "space-between",
                  }}
                >
                  <Label size={20}>
                    {group === "hatch" ? "Vinden Events" : "Community Events"}
                  </Label>
                  <Pill
                    label="View All"
                    accessibilityLabel={"View all " + group + " events"}
                    tone="gray"
                    onPress={() => onSection(group)}
                  />
                </View>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={{ paddingHorizontal: 16, gap: 16 }}
                >
                  {items.map((e: any) => card(e, true))}
                </ScrollView>
              </View>
            ) : null;
          })
        ) : (
          <View style={{ paddingHorizontal: 16, paddingTop: 16, gap: 16 }}>
            {events.map((e: any) => card(e))}
          </View>
        )}
        {!events.length ? (
          <EmptyEvents filtered={filtered} mine={scope === "mine"} />
        ) : null}
        {!events.length && data.recommendations.length ? (
          <View
            style={{
              padding: 16,
              gap: 16,
              borderTopWidth: 1,
              borderTopColor: C.line,
            }}
          >
            <Label size={20}>Recommended Events</Label>
            {data.recommendations.map((e: any) => card(e))}
          </View>
        ) : null}
        {hasNextPage ? (
          <View style={{ padding: 16 }}>
            <Pill
              label={isFetchingNextPage ? "Loading…" : "Load more"}
              tone="gray"
              disabled={isFetchingNextPage}
              onPress={() => fetchNextPage()}
            />
          </View>
        ) : null}
      </ScrollView>
      <BottomSheet visible={!!options} onClose={() => setOptions(null)}>
        <View style={{ padding: 16, gap: 16 }}>
          <Label size={20}>{options?.title}</Label>
          <Pill
            label="View Event"
            onPress={() => {
              setOptions(null);
              router.push("/events/" + options.id);
            }}
          />
          <Pill label="Close" tone="gray" onPress={() => setOptions(null)} />
        </View>
      </BottomSheet>
    </>
  );
}
export default function EventsScreen() {
  const insets = useSafeAreaInsets();
  const [tab, setTab] = useState<"discover" | "mine">("discover");
  const [chip, setChip] = useState("all");
  const [filters, setFilters] = useState<EventFilters>({});
  const [filterOpen, setFilterOpen] = useState(false);
  const [typesOpen, setTypesOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [section, setSection] = useState("all");
  const count = Object.values(filters).filter(Boolean).length;
  return (
    <View style={{ flex: 1, backgroundColor: "#fff", paddingTop: insets.top }}>
      {section !== "all" ? (
        <View
          style={{
            height: 41,
            paddingHorizontal: 16,
            borderBottomWidth: 1,
            borderBottomColor: C.line,
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <GlyphButton
            name="close"
            label="Close event section"
            onPress={() => setSection("all")}
          />
          <Label size={20}>
            {section === "hatch" ? "Vinden Events" : "Community Events"}
          </Label>
          <GlyphButton
            name="search"
            label="Search events"
            onPress={() => setSearchOpen(!searchOpen)}
          />
        </View>
      ) : (
        <View
          style={{
            height: 41,
            flexDirection: "row",
            alignItems: "center",
            paddingHorizontal: 16,
            borderBottomWidth: 1,
            borderBottomColor: C.line,
            gap: 12,
          }}
        >
          {(["discover", "mine"] as const).map((t) => (
            <Pressable
              key={t}
              accessibilityRole="button"
              accessibilityLabel={
                t === "discover" ? "Discover events" : "My Events"
              }
              onPress={() => {
                if (tab === t && t === "discover") setTypesOpen(true);
                else setTab(t);
              }}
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
                name={
                  t === "discover"
                    ? tab === t
                      ? "eventDiscoverActive"
                      : "eventDiscover"
                    : "communityEvents"
                }
                size={20}
                color={tab === t ? C.blue : C.muted}
              />
              <Text
                style={{
                  fontSize: 14,
                  fontFamily: "Graphik-Medium",
                  color: tab === t ? C.blue : C.muted,
                }}
              >
                {t === "discover" ? "Discover" : "My Events"}
              </Text>
              {t === "discover" ? (
                <FIcon
                  name="chevronDown"
                  size={16}
                  color={tab === t ? C.blue : C.muted}
                />
              ) : null}
            </Pressable>
          ))}
          <View style={{ flex: 1 }} />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Filter events"
            onPress={() => setFilterOpen(true)}
          >
            <FIcon
              name={count ? "eventFilterActive" : "eventFilter"}
              size={24}
              color={count ? C.blue : C.dark}
            />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Search events"
            onPress={() => setSearchOpen(!searchOpen)}
          >
            <FIcon name="search" size={24} color={C.dark} />
          </Pressable>
        </View>
      )}
      {searchOpen ? (
        <View style={{ padding: 16 }}>
          <SearchField
            value={search}
            onChangeText={setSearch}
            label="Search events"
          />
        </View>
      ) : null}
      <View style={{ paddingHorizontal: 16, paddingVertical: 16 }}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <Chips
            options={EVENT_CHIPS.map((key) => ({
              key,
              label: EVENT_CHIP_LABELS[key],
            }))}
            selected={[chip]}
            onSelect={setChip}
          />
        </ScrollView>
      </View>
      {count ? (
        <View
          style={{
            paddingHorizontal: 16,
            paddingBottom: 8,
            flexDirection: "row",
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          <Label size={20}>Results</Label>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Clear event filters"
            onPress={() => setFilters({})}
            style={{
              backgroundColor: "#fffbe7",
              borderRadius: 20,
              paddingHorizontal: 12,
              paddingVertical: 6,
            }}
          >
            <Text style={{ fontSize: 12 }}>
              {count} {count === 1 ? "filter" : "filters"} applied ×
            </Text>
          </Pressable>
        </View>
      ) : null}
      <QueryBoundary key={JSON.stringify({ tab, chip, filters })}>
        <EventList
          scope={tab}
          chip={chip}
          filters={filters}
          search={search}
          section={section}
          onSection={setSection}
        />
      </QueryBoundary>
      {tab === "mine" ? (
        <View
          style={{ padding: 12, borderTopWidth: 1, borderTopColor: C.line }}
        >
          <Pill
            label="+ Host Event"
            onPress={() => router.push("/events/new")}
          />
        </View>
      ) : null}
      {filterOpen ? (
        <EventFilterSheet
          value={filters}
          onClose={() => setFilterOpen(false)}
          onApply={(v) => {
            setFilters(v);
            setFilterOpen(false);
          }}
        />
      ) : null}
      <BottomSheet visible={typesOpen} onClose={() => setTypesOpen(false)}>
        <View style={{ padding: 24, gap: 12, alignItems: "center" }}>
          <Pill
            label="All"
            tone={!filters.eventType ? "blue" : "gray"}
            onPress={() => {
              setFilters((v) => ({ ...v, eventType: undefined }));
              setTypesOpen(false);
            }}
          />
          <Chips
            options={EVENT_TYPES.map((key) => ({
              key,
              label: EVENT_TYPE_LABELS[key],
            }))}
            selected={filters.eventType ? [filters.eventType] : []}
            onSelect={(eventType) => {
              setFilters((v) => ({ ...v, eventType }));
              setTypesOpen(false);
            }}
          />
        </View>
      </BottomSheet>
    </View>
  );
}
