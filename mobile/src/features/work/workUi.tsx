import { Image, Pressable, View } from "react-native";
import { Text } from "@hatch/ui";
import { useQuery } from "@tanstack/react-query";
import { C, Label } from "../communities/communityUi";
import { CircleAvatar } from "../home/homeUi";
export {
  C,
  Label,
  Pill,
  Header,
  GlyphButton,
  Field,
  Notice,
  SearchField,
  Chips,
} from "../communities/communityUi";
export function Copy({
  children,
  muted = false,
}: {
  children: React.ReactNode;
  muted?: boolean;
}) {
  return (
    <Text
      style={{
        fontSize: 14,
        lineHeight: 22,
        color: muted ? C.muted : C.dark,
        fontFamily: "Graphik-Regular",
      }}
    >
      {children}
    </Text>
  );
}
export function WorkCover({ work }: { work: any }) {
  const cached = useQuery<string>({
    queryKey: ["media", "url", work.coverMediaId || "none"],
    queryFn: async () => "",
    enabled: false,
  });
  const url = work.coverUrl || cached.data;
  return url ? (
    <Image
      source={{ uri: url }}
      style={{ width: "100%", height: 220, borderRadius: 12 }}
    />
  ) : (
    <View
      style={{
        height: 190,
        borderRadius: 12,
        backgroundColor: work.coverColor,
        justifyContent: "center",
        padding: 24,
        overflow: "hidden",
      }}
    >
      <View
        style={{
          position: "absolute",
          width: 200,
          height: 200,
          borderRadius: 100,
          backgroundColor: "rgba(255,255,255,.12)",
          right: -50,
          top: -80,
        }}
      />
      <Text
        style={{
          fontFamily: "Graphik-Medium",
          fontSize: 26,
          lineHeight: 34,
          color: "#fff",
        }}
      >
        {work.title}
      </Text>
      <Text style={{ fontSize: 12, color: "#ffffffcc", marginTop: 12 }}>
        {work.typeLabel}
      </Text>
    </View>
  );
}
export function WorkAuthor({ work }: { work: any }) {
  return (
    <View style={{ flexDirection: "row", gap: 10, alignItems: "center" }}>
      <CircleAvatar
        uri={work.authorAvatarUrl}
        name={work.authorName}
        size={40}
      />
      <View style={{ flex: 1 }}>
        <Label>{work.authorName}</Label>
        <Copy muted>
          {work.authorRole ||
            (work.authorUsername ? "@" + work.authorUsername : work.typeLabel)}
        </Copy>
      </View>
    </View>
  );
}
export function WorkChips({
  items,
  blue = false,
}: {
  items: string[];
  blue?: boolean;
}) {
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
      {items.map((s, i) => (
        <View
          key={s + i}
          style={{
            borderRadius: 16,
            paddingHorizontal: 12,
            paddingVertical: 4,
            backgroundColor: blue ? C.chipBlueBg : C.gray,
          }}
        >
          <Text
            style={{
              fontSize: 14,
              lineHeight: 20,
              color: blue ? C.blueText : C.dark,
            }}
          >
            {s}
          </Text>
        </View>
      ))}
    </View>
  );
}
export function Skeleton() {
  return (
    <View accessibilityLabel="Loading work" style={{ padding: 16, gap: 16 }}>
      {[40, 24, 18, 200, 28, 40].map((height, i) => (
        <View
          key={i}
          style={{
            height,
            borderRadius: 12,
            backgroundColor: C.gray,
            width: i === 1 ? "75%" : "100%",
          }}
        />
      ))}
    </View>
  );
}
export function Choice({
  label,
  selected,
  onPress,
  detail,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
  detail?: string;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected }}
      onPress={onPress}
      style={{
        padding: 16,
        borderRadius: 16,
        borderWidth: 1,
        borderColor: selected ? C.blue : C.line,
        backgroundColor: selected ? "#f2f6ff" : "white",
        gap: 4,
        flexDirection: "row",
        alignItems: "center",
      }}
    >
      <View style={{ flex: 1 }}>
        <Label>{label}</Label>
        {detail ? <Copy muted>{detail}</Copy> : null}
      </View>
      <Text style={{ color: selected ? C.blue : C.muted, fontSize: 20 }}>
        {selected ? "✓" : "○"}
      </Text>
    </Pressable>
  );
}
