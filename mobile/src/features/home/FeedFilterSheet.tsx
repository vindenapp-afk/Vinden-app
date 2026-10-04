import { Image, Pressable, View, useWindowDimensions } from "react-native";
import { Text } from "@hatch/ui";
import { BottomSheet } from "../../components/BottomSheet";

export const FEED_FILTERS: { id: string; label: string }[] = [
  { id: "post", label: "Post" },
  { id: "short", label: "Short" },
  { id: "work", label: "Work" },
  { id: "blog", label: "Blog" },
  { id: "podcast", label: "Podcast" },
  { id: "event", label: "Event" },
  { id: "product", label: "Product" },
];

// Post types each filter id matches — mirrors frontend/src/features/home/HomeFeedScreen.jsx's
// FILTER_POST_TYPES. GET /feed/home is cursor-only, not filterable server-side, so this
// narrows the already-loaded page client-side, same as web.
export const FILTER_POST_TYPES: Record<string, string[]> = {
  post: ["text", "media"],
  work: ["work"],
  blog: ["article"],
  event: ["event"],
  short: ["short_video"],
  podcast: ["podcast"],
  product: ["product"],
};

/* eslint-disable @typescript-eslint/no-require-imports */
const ART: Record<string, number> = {
  all: require("../../../assets/home/flt-all.png"),
  post: require("../../../assets/home/flt-post.png"),
  short: require("../../../assets/home/flt-short.png"),
  work: require("../../../assets/home/flt-work.png"),
  blog: require("../../../assets/home/flt-blog.png"),
  podcast: require("../../../assets/home/flt-podcast.png"),
  event: require("../../../assets/home/flt-event.png"),
  product: require("../../../assets/home/flt-product.png"),
};

function Chip({
  id,
  label,
  selected,
  compact,
  onPress,
}: {
  id: string;
  label: string;
  selected: boolean;
  compact: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      style={{
        minHeight: 44,
        borderRadius: 22,
        paddingHorizontal: compact ? 8 : 12,
        paddingVertical: 8,
        flexDirection: "row",
        alignItems: "center",
        gap: 8,
        backgroundColor: selected ? "#2979ff" : "#eeeff2",
      }}
    >
      <Image
        source={ART[id]}
        style={{ width: 14, height: 14 }}
        resizeMode="contain"
      />
      <Text
        style={{
          fontSize: 14,
          lineHeight: 20,
          fontFamily: "Graphik-Medium",
          color: selected ? "#ffffff" : "#60646c",
        }}
      >
        {label}
      </Text>
    </Pressable>
  );
}

/**
 * Figma: Home/Home/Filter Feeds.png — "All" on its own row, then the post
 * kinds in centred rows of 4 and 3 (32pt pills, 12pt gaps).
 */
export function FeedFilterSheet({
  visible,
  active,
  onSelect,
  onClose,
}: {
  visible: boolean;
  active: string | null;
  onSelect: (id: string | null) => void;
  onClose: () => void;
}) {
  const { width } = useWindowDimensions();
  const compact = width < 390;
  const pick = (id: string | null) => {
    onSelect(id);
    onClose();
  };
  const row = (ids: typeof FEED_FILTERS) => (
    <View
      style={{
        flexDirection: "row",
        flexWrap: "wrap",
        justifyContent: "center",
        gap: compact ? 8 : 12,
      }}
    >
      {ids.map((f) => (
        <Chip
          key={f.id}
          id={f.id}
          label={f.label}
          compact={compact}
          selected={active === f.id}
          onPress={() => pick(f.id)}
        />
      ))}
    </View>
  );
  return (
    <BottomSheet visible={visible} onClose={onClose} bottomPad={16}>
      <View style={{ marginTop: 22, gap: 12, paddingHorizontal: 12 }}>
        <View style={{ alignItems: "center" }}>
          <Chip
            id="all"
            label="All"
            compact={compact}
            selected={!active}
            onPress={() => pick(null)}
          />
        </View>
        {row(FEED_FILTERS.slice(0, 4))}
        {row(FEED_FILTERS.slice(4))}
      </View>
    </BottomSheet>
  );
}
