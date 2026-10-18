import {
  Image,
  Platform,
  Pressable,
  View,
  useWindowDimensions,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Text } from "@hatch/ui";
import { router } from "expo-router";
import { FIcon } from "../../components/FIcon";
import { C, GlyphButton, Label, Pill } from "../communities/communityUi";
import { CircleAvatar } from "../home/homeUi";

export { C, GlyphButton, Label, Pill };
export function EventNavigation() {
  const insets = useSafeAreaInsets();
  return (
    <View
      style={{
        height: 53 + insets.bottom,
        paddingTop: 8,
        paddingBottom: insets.bottom,
        borderTopWidth: 1,
        borderTopColor: "#ececf0",
        flexDirection: "row",
        backgroundColor: "#fff",
      }}
    >
      {(
        [
          { route: "/home", label: "Home", icon: "homeOutline" },
          { route: "/community", label: "Community", icon: "people" },
          { route: "/events", label: "Events", icon: "eventsActive" },
          { route: "/work", label: "Work", icon: "briefcase" },
          { route: "/jobs", label: "Jobs", icon: "jobs" },
        ] as const
      ).map((t) => (
        <Pressable
          key={t.route}
          accessibilityRole="button"
          accessibilityLabel={"Go to " + t.label}
          onPress={() => router.replace(t.route)}
          style={{ flex: 1, alignItems: "center" }}
        >
          <FIcon
            name={t.icon}
            size={26}
            color={t.route === "/events" ? C.blue : C.muted}
          />
          <Text
            style={{
              fontSize: 13,
              lineHeight: 16,
              fontFamily: "Graphik-Medium",
              color: t.route === "/events" ? C.blue : C.muted,
              marginTop: 2,
            }}
          >
            {t.label}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}
export const personName = (p: any) =>
  [p.firstName, p.lastName].filter(Boolean).join(" ") || p.username || "Member";

// No poster URL is returned by the current event DTO. Keep a neutral, truthful
// fallback instead of showing someone else's exported event poster.
export function EventPoster({
  event,
  compact = false,
}: {
  event: any;
  compact?: boolean;
}) {
  return event.posterUrl ? (
    <Image
      accessibilityLabel="Event poster"
      source={{ uri: event.posterUrl }}
      style={{ width: "100%", aspectRatio: 1 }}
      resizeMode="cover"
    />
  ) : (
    <View
      accessibilityLabel="Event poster"
      style={{
        aspectRatio: 1,
        backgroundColor: event.posterColor || "#232044",
        padding: compact ? 20 : 24,
        justifyContent: "space-between",
        overflow: "hidden",
      }}
    >
      <View
        style={{
          position: "absolute",
          width: "100%",
          height: "100%",
          backgroundColor: "#161425",
          opacity: 0.25,
          transform: [{ rotate: "30deg" }],
          left: "40%",
          top: "30%",
          borderRadius: 60,
        }}
      />
      <Text
        style={{ color: "#fff", fontSize: 24, fontFamily: "Graphik-Medium" }}
      >
        Vinden
      </Text>
      <Text
        numberOfLines={5}
        style={{
          color: "#fff",
          fontSize: compact ? 26 : 30,
          lineHeight: compact ? 34 : 38,
          fontFamily: "Graphik-Medium",
        }}
      >
        {event.title}
      </Text>
      <Text style={{ color: "#fff", fontSize: 16, lineHeight: 24 }}>
        {event.posterDateBadge} · {event.posterTimeBadge}
      </Text>
    </View>
  );
}

export function AttendeeAvatars({ people = [] }: { people?: any[] }) {
  return (
    <View style={{ flexDirection: "row", paddingRight: people.length ? 4 : 0 }}>
      {people.slice(0, 3).map((p, i) => (
        <View
          key={p.id || i}
          style={{
            marginLeft: i ? -8 : 0,
            borderWidth: 2,
            borderColor: "#fff",
            borderRadius: 30,
          }}
        >
          <CircleAvatar uri={p.avatarUrl} name={personName(p)} size={28} />
        </View>
      ))}
    </View>
  );
}

export function EventCard({
  event,
  width,
  onOptions,
}: {
  event: any;
  width?: number;
  onOptions: (event: any) => void;
}) {
  return (
    <View
      style={{
        width,
        borderWidth: 1,
        borderColor: C.line,
        borderRadius: 16,
        overflow: "hidden",
        backgroundColor: "#f8f8fa",
      }}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={"Open " + event.title}
        onPress={() => router.push(`/events/${event.id}`)}
      >
        <EventPoster event={event} compact />
        <View style={{ paddingHorizontal: 16, paddingTop: 16, gap: 8 }}>
          <Label size={20}>{event.title}</Label>
          <Text style={{ fontSize: 16, lineHeight: 24, color: C.dark }}>
            {event.dateLine}
          </Text>
        </View>
      </Pressable>
      <View
        style={{
          padding: 16,
          paddingTop: 12,
          flexDirection: "row",
          alignItems: "center",
          gap: 8,
        }}
      >
        <View style={{ flex: 1 }}>
          <Text
            style={{
              fontSize: 14,
              fontFamily: "Graphik-Medium",
              color: C.dark,
            }}
          >
            {event.attendeeCount.toLocaleString()} going
          </Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={"View event " + event.title}
          onPress={() => router.push(`/events/${event.id}`)}
          style={{
            borderRadius: 20,
            paddingHorizontal: 12,
            paddingVertical: 8,
            backgroundColor: event.isAttending ? "#e1f2e9" : C.chipBlueBg,
          }}
        >
          <Text
            style={{
              fontSize: 14,
              fontFamily: "Graphik-Medium",
              color: event.isAttending ? "#168a60" : C.blueText,
            }}
          >
            {event.isAttending ? "✓ Attending" : "View Event"}
          </Text>
        </Pressable>
        <GlyphButton
          name="dots"
          label={"Options for " + event.title}
          onPress={() => onOptions(event)}
        />
      </View>
    </View>
  );
}

export function EmptyEvents({
  filtered = false,
  mine = false,
}: {
  filtered?: boolean;
  mine?: boolean;
}) {
  const { width: windowWidth } = useWindowDimensions();
  const artSize = Math.min(
    360,
    (Platform.OS === "web" ? Math.min(windowWidth, 393) : windowWidth) - 32,
  );
  return (
    <View
      style={{
        paddingHorizontal: 16,
        paddingVertical: 32,
        alignItems: "center",
        gap: 16,
      }}
    >
      <Image
        source={require("../../../assets/events/empty-events.png")}
        style={{ width: artSize, height: artSize }}
        resizeMode="contain"
      />
      <Text
        style={{
          fontSize: 20,
          lineHeight: 28,
          fontFamily: "Graphik-Medium",
          textAlign: "center",
          color: C.dark,
        }}
      >
        {filtered
          ? "No events found with the current filters"
          : mine
            ? "No events yet"
            : "No events to show"}
      </Text>
      <Text
        style={{
          fontSize: 14,
          lineHeight: 22,
          color: C.muted,
          textAlign: "center",
        }}
      >
        {filtered
          ? "Try adjusting your filters to find events that suit you."
          : mine
            ? "Events you attend or host will appear here."
            : "Check back soon for upcoming events."}
      </Text>
    </View>
  );
}
