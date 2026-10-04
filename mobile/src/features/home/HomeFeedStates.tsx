import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { Text } from "@hatch/ui";
import { FIcon } from "../../components/FIcon";
import { HOME } from "./homeUi";

export function FeedButton({
  label,
  onPress,
  secondary = false,
  disabled = false,
}: {
  label: string;
  onPress: () => void;
  secondary?: boolean;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      accessibilityState={{ disabled }}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        secondary && styles.secondary,
        { opacity: pressed ? 0.7 : 1 },
      ]}
    >
      <Text style={[styles.buttonLabel, secondary && { color: HOME.blueText }]}>
        {label}
      </Text>
    </Pressable>
  );
}

export function FeedEmptyState({
  filtered,
  moreAvailable,
  onClear,
  onCreate,
  onExplore,
  hiddenAll = false,
  onRestore,
}: {
  filtered: boolean;
  moreAvailable: boolean;
  onClear: () => void;
  onCreate: () => void;
  onExplore: () => void;
  hiddenAll?: boolean;
  onRestore?: () => void;
}) {
  return (
    <View style={styles.empty}>
      <View style={styles.emptyIcon}>
        <FIcon
          name={filtered ? "search" : "homeOutline"}
          size={32}
          color={HOME.blue}
        />
      </View>
      <Text accessibilityRole="header" style={styles.title}>
        {hiddenAll ? "You have hidden these posts" : filtered ? "No posts in this view" : "Make yourself at home"}
      </Text>
      <Text style={styles.copy}>
        {hiddenAll ? "Your posts are still here. Show them again or refresh your feed for new updates." : filtered
          ? moreAvailable
            ? "More posts are available. Load the next page to keep looking, or see everything in your feed."
            : "There are no posts matching this filter. Try another category or return to All."
          : "Share what you are working on, connect with people, or find a community that feels like you."}
      </Text>
      {hiddenAll ? <FeedButton label="Show hidden posts" secondary onPress={onRestore || onClear} /> : filtered ? (
        <FeedButton label="Show all posts" secondary onPress={onClear} />
      ) : (
        <>
          <FeedButton label="Create your first post" onPress={onCreate} />
          <FeedButton
            label="Explore communities"
            secondary
            onPress={onExplore}
          />
        </>
      )}
    </View>
  );
}

export function FeedUnavailable({ onRetry }: { onRetry: () => void }) {
  return (
    <View style={styles.empty}>
      <View style={styles.emptyIcon}>
        <FIcon name="repost" size={30} color={HOME.blue} />
      </View>
      <Text accessibilityRole="header" style={styles.title}>
        Your feed could not load
      </Text>
      <Text style={styles.copy}>
        Check your connection and try again. You can still use the search and
        navigation above.
      </Text>
      <FeedButton label="Try again" onPress={onRetry} />
    </View>
  );
}

export function FeedSkeleton() {
  return (
    <ScrollView
      accessible
      accessibilityLabel="Loading your feed"
      contentContainerStyle={{ paddingBottom: 24 }}
    >
      {[0, 1].map((key) => (
        <View key={key} style={styles.skeletonCard}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
            <View
              style={[
                styles.skeleton,
                { width: 64, height: 64, borderRadius: 32 },
              ]}
            />
            <View style={{ flex: 1, gap: 8 }}>
              <View style={[styles.skeleton, { width: "64%", height: 14 }]} />
              <View style={[styles.skeleton, { width: "85%", height: 10 }]} />
              <View style={[styles.skeleton, { width: "35%", height: 10 }]} />
            </View>
          </View>
          <View style={[styles.skeleton, { height: 12, marginTop: 18 }]} />
          <View
            style={[
              styles.skeleton,
              { height: 12, width: "85%", marginTop: 8 },
            ]}
          />
          <View
            style={[
              styles.skeleton,
              { height: 210, marginTop: 18, borderRadius: 8 },
            ]}
          />
          <View
            style={[
              styles.skeleton,
              { height: 16, width: "48%", marginTop: 18 },
            ]}
          />
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  empty: {
    flexGrow: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 28,
    paddingVertical: 48,
    gap: 12,
  },
  emptyIcon: {
    width: 72,
    height: 72,
    borderRadius: 24,
    backgroundColor: HOME.chipBlueBg,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 4,
  },
  title: {
    fontSize: 20,
    lineHeight: 28,
    fontFamily: "Graphik-Medium",
    color: HOME.dark,
    textAlign: "center",
  },
  copy: {
    fontSize: 14,
    lineHeight: 22,
    color: "#60646c",
    textAlign: "center",
    maxWidth: 310,
    marginBottom: 8,
  },
  button: {
    minHeight: 44,
    borderRadius: 24,
    paddingHorizontal: 20,
    paddingVertical: 12,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: HOME.blue,
  },
  secondary: { backgroundColor: HOME.chipBlueBg },
  buttonLabel: {
    fontSize: 14,
    lineHeight: 20,
    fontFamily: "Graphik-Medium",
    color: "#ffffff",
    textAlign: "center",
  },
  skeletonCard: {
    padding: HOME.side,
    borderBottomWidth: 1,
    borderBottomColor: HOME.line,
  },
  skeleton: { backgroundColor: "#eeeff2", borderRadius: 4 },
});
