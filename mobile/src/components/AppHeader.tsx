import { Pressable, StyleSheet, View } from "react-native";
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Text } from "@hatch/ui";
import { FIcon } from "./FIcon";
import { CircleAvatar, HOME } from "../features/home/homeUi";
import { useAuth } from "../state/AuthProvider";
import { useNotificationCount } from "../services/notifications.hooks";
import { useSocketEvent } from "../realtime/SocketProvider";

function HeaderIcon({
  name,
  label,
  count = 0,
  onPress,
}: {
  name: "search" | "bell";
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

/**
 * Top bar for the landing tab: your avatar (opens your profile), search and
 * notifications. There is no messages entry; messaging was removed.
 */
export function AppHeader() {
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const unreadNotifications = useNotificationCount(useSocketEvent);
  const firstName = user?.firstName;
  return (
    <View style={{ paddingTop: insets.top + 6, backgroundColor: "#ffffff" }}>
      <View style={styles.header}>
        <Pressable
          onPress={() => router.push("/profile")}
          accessibilityRole="button"
          accessibilityLabel="Open your profile"
          style={({ pressed }) => [styles.profile, pressed && styles.pressed]}
        >
          <CircleAvatar
            uri={user?.avatarUrl}
            name={[firstName, user?.lastName].filter(Boolean).join(" ")}
            size={32}
          />
          <Text numberOfLines={1} style={styles.greeting}>
            Hi, {firstName?.trim() || "there"}
          </Text>
        </Pressable>
        <View style={styles.headerActions}>
          <HeaderIcon
            name="search"
            label="Search"
            onPress={() => router.push("/search" as any)}
          />
          <HeaderIcon
            name="bell"
            label="Notifications"
            count={unreadNotifications}
            onPress={() => router.push("/notifications")}
          />
        </View>
      </View>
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
});
