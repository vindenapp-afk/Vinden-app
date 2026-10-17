import { Image, Pressable, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Text } from "@hatch/ui";
import { FIcon } from "../../components/FIcon";
import { CircleAvatar, HOME } from "./homeUi";
import { FEED_FILTERS } from "./FeedFilterSheet";

// eslint-disable-next-line @typescript-eslint/no-require-imports
const FILTER_LOGO = require("../../../assets/brand/vinden-sunrise.png");

function HeaderIcon({
  name,
  label,
  count = 0,
  onPress,
}: {
  name: "search" | "bell" | "chat";
  label: string;
  count?: number;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={count > 0 ? label + ", " + count + " unread" : label}
      style={({ pressed }) => [styles.headerAction, pressed && styles.pressed]}
    >
      <FIcon name={name} size={26} color={HOME.dark} />
      {count > 0 ? (
        <View pointerEvents="none" style={styles.badge}>
          <Text maxFontSizeMultiplier={1.2} style={styles.badgeText}>
            {count > 99 ? "99+" : count}
          </Text>
        </View>
      ) : null}
    </Pressable>
  );
}

export function HomeHeader({
  firstName,
  lastName,
  avatarUrl,
  unreadNotifications,
  unreadMessages,
  onProfile,
  onSearch,
  onNotifications,
  onMessages,
}: {
  firstName?: string;
  lastName?: string;
  avatarUrl?: string | null;
  unreadNotifications?: number;
  unreadMessages?: number;
  onProfile: () => void;
  onSearch: () => void;
  onNotifications: () => void;
  onMessages: () => void;
}) {
  const insets = useSafeAreaInsets();
  return (
    <View style={{ paddingTop: insets.top + 6, backgroundColor: "#ffffff" }}>
      <View style={styles.header}>
        <Pressable
          onPress={onProfile}
          accessibilityRole="button"
          accessibilityLabel="Open your profile"
          style={({ pressed }) => [styles.profile, pressed && styles.pressed]}
        >
          <CircleAvatar
            uri={avatarUrl}
            name={[firstName, lastName].filter(Boolean).join(" ")}
            size={32}
          />
          <Text numberOfLines={1} style={styles.greeting}>
            Hi, {firstName?.trim() || "there"}
          </Text>
        </Pressable>
        <View style={styles.headerActions}>
          <HeaderIcon name="search" label="Search" onPress={onSearch} />
          <HeaderIcon
            name="bell"
            label="Notifications"
            count={unreadNotifications}
            onPress={onNotifications}
          />
          <HeaderIcon
            name="chat"
            label="Messages"
            count={unreadMessages}
            onPress={onMessages}
          />
        </View>
      </View>
    </View>
  );
}

export function FilterBar({
  filter,
  onOpenFilter,
  onOpenAdd,
}: {
  filter: string | null;
  onOpenFilter: () => void;
  onOpenAdd: () => void;
}) {
  const label = FEED_FILTERS.find((f) => f.id === filter)?.label || "All";
  return (
    <View style={styles.filterBar}>
      <Pressable
        onPress={onOpenFilter}
        accessibilityRole="button"
        accessibilityLabel="Filter feed"
        accessibilityHint={"Current filter: " + label}
        style={({ pressed }) => [styles.filter, pressed && styles.pressed]}
      >
        <Image
          accessibilityLabel="Vinden feed"
          source={FILTER_LOGO}
          style={{ width: 22, height: 22, borderRadius: 6 }}
          resizeMode="contain"
        />
        <Text numberOfLines={1} style={styles.filterLabel}>
          {label}
        </Text>
        <FIcon name="chevronDown" size={16} color={HOME.blue} />
      </Pressable>
      <Pressable
        onPress={onOpenAdd}
        accessibilityRole="button"
        accessibilityLabel="Add new"
        style={({ pressed }) => [styles.addAction, pressed && styles.pressed]}
      >
        <View style={styles.addPill}>
          <FIcon name="plus" size={16} color="#ffffff" />
          <Text style={styles.addLabel}>Add New</Text>
        </View>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    paddingHorizontal: HOME.side,
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
  },
  profile: {
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    flex: 1,
    minWidth: 0,
    borderRadius: 8,
  },
  greeting: {
    flexShrink: 1,
    marginLeft: 10,
    marginRight: 4,
    fontSize: 19,
    lineHeight: 26,
    fontFamily: "Graphik-Medium",
    color: HOME.dark,
  },
  headerActions: { flexDirection: "row", flexShrink: 0 },
  headerAction: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 22,
  },
  badge: {
    position: "absolute",
    top: 3,
    right: 2,
    minWidth: 17,
    height: 17,
    paddingHorizontal: 4,
    borderRadius: 9,
    borderWidth: 1.5,
    borderColor: "#ffffff",
    backgroundColor: "#e5484d",
    alignItems: "center",
    justifyContent: "center",
  },
  badgeText: {
    color: "#ffffff",
    fontSize: 9,
    lineHeight: 12,
    fontFamily: "Graphik-Medium",
  },
  pressed: { opacity: 0.65 },
  filterBar: {
    marginTop: 6,
    minHeight: 48,
    paddingRight: HOME.side,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderBottomWidth: 1,
    borderBottomColor: HOME.line,
    backgroundColor: "#ffffff",
  },
  filter: {
    minHeight: 48,
    maxWidth: "60%",
    paddingLeft: HOME.side,
    paddingRight: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderBottomWidth: 2,
    borderBottomColor: HOME.blue,
    marginBottom: -1,
  },
  filterLabel: {
    flexShrink: 1,
    fontSize: 16,
    lineHeight: 22,
    fontFamily: "Graphik-Medium",
    color: HOME.blue,
  },
  addAction: { minHeight: 44, justifyContent: "center", marginLeft: 12 },
  addPill: {
    minHeight: 28,
    borderRadius: 16,
    paddingHorizontal: 11,
    paddingVertical: 4,
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: HOME.blue,
  },
  addLabel: {
    fontSize: 14,
    lineHeight: 20,
    fontFamily: "Graphik-Medium",
    color: "#ffffff",
  },
});
