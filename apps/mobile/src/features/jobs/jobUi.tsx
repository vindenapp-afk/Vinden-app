import { BRAND } from "../../brand/palette";
﻿import { Image, Pressable, View } from "react-native";
import { Text } from "../../ui";
import { C, Label } from "../communities/communityUi";
import { FIcon } from "../../components/FIcon";
export {
  C,
  Label,
  Header,
  GlyphButton,
  Field,
  Notice,
  SearchField,
  Chips,
} from "../communities/communityUi";
export { Copy } from "../work/workUi";
export function JobButton({
  label,
  onPress,
  disabled,
  tone = "navy",
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  tone?: "navy" | "blue" | "gray" | "green" | "soft";
}) {
  const background =
    tone === "navy"
      ? BRAND.navy
      : tone === "blue"
        ? C.blue
        : tone === "green"
          ? "#e5f6ec"
          : tone === "soft"
            ? "#edf2ff"
            : C.gray;
  return (
    <Pressable
      hitSlop={{ top: 6, bottom: 6 }}
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      style={{
        minHeight: 32,
        paddingHorizontal: 16,
        borderRadius: 6,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: background,
        opacity: disabled ? 0.5 : 1,
      }}
    >
      <Text
        style={{
          fontSize: 14,
          lineHeight: 20,
          fontFamily: "Graphik-Medium",
          color:
            tone === "navy" || tone === "blue"
              ? "white"
              : tone === "green"
                ? "#278861"
                : tone === "soft"
                  ? C.blueText
                  : C.muted,
        }}
      >
        {label}
      </Text>
    </Pressable>
  );
}
export function CompanyIdentity({ company }: { company: any }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
      {company.logoUrl ? (
        <Image
          source={{ uri: company.logoUrl }}
          style={{
            width: 64,
            height: 64,
            borderRadius: 8,
            borderWidth: 1,
            borderColor: C.line,
          }}
        />
      ) : (
        <View
          style={{
            width: 64,
            height: 64,
            borderRadius: 8,
            backgroundColor: "#f7f8fb",
            borderWidth: 1,
            borderColor: C.line,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Text
            style={{
              fontSize: 24,
              fontFamily: "Graphik-Medium",
              color: company.logoColor,
            }}
          >
            {company.name?.slice(0, 2).toUpperCase()}
          </Text>
        </View>
      )}
      <View style={{ flex: 1, gap: 2 }}>
        <Label size={18}>{company.name}</Label>
        {company.tagline ? (
          <Text
            numberOfLines={2}
            style={{ fontSize: 14, lineHeight: 20, color: C.dark }}
          >
            {company.tagline}
          </Text>
        ) : null}
        {company.sizeLabel ? (
          <Text style={{ fontSize: 14, lineHeight: 20, color: C.muted }}>
            {company.sizeLabel}
          </Text>
        ) : null}
      </View>
    </View>
  );
}
export function JobTags({ items }: { items: string[] }) {
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
      {items.map((t, n) => (
        <View
          key={t + n}
          style={{
            backgroundColor: C.gray,
            borderRadius: 3,
            paddingHorizontal: 4,
            paddingVertical: 2,
          }}
        >
          <Text style={{ fontSize: 14, lineHeight: 20, color: C.dark }}>
            {t}
          </Text>
        </View>
      ))}
    </View>
  );
}
export function JobStatus({ job }: { job: any }) {
  return (
    <View style={{ gap: 4 }}>
      <Text
        style={{
          fontSize: 12,
          lineHeight: 18,
          fontFamily: "Graphik-Medium",
          color:
            job.statusColor === "purple"
              ? "#b47ff2"
              : job.statusColor === "amber"
                ? "#b88021"
                : "#2fa478",
        }}
      >
        {job.statusLabel?.toUpperCase()}
      </Text>
      <Text style={{ fontSize: 12, lineHeight: 18, color: C.muted }}>
        {job.postedLabel?.toUpperCase()}
      </Text>
    </View>
  );
}
export function JobSkeleton() {
  return (
    <View accessibilityLabel="Loading jobs" style={{ padding: 16, gap: 16 }}>
      {[64, 20, 150, 64, 20, 150].map((height, n) => (
        <View
          key={n}
          style={{ height, backgroundColor: C.gray, borderRadius: 8 }}
        />
      ))}
    </View>
  );
}
export function JobChips({
  options,
  selected,
  onSelect,
}: {
  options: { key: string; label: string }[];
  selected: string[];
  onSelect: (key: string) => void;
}) {
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
      {options.map((o) => (
        <Pressable
          key={o.key}
          accessibilityRole="button"
          accessibilityLabel={o.label}
          accessibilityState={{ selected: selected.includes(o.key) }}
          onPress={() => onSelect(o.key)}
          style={{
            borderWidth: 1,
            borderColor: selected.includes(o.key) ? "#afc6ff" : C.line,
            backgroundColor: selected.includes(o.key) ? "#edf3ff" : C.gray,
            borderRadius: 6,
            paddingHorizontal: 10,
            paddingVertical: 4,
          }}
        >
          <Text
            style={{
              fontSize: 14,
              lineHeight: 20,
              color: selected.includes(o.key) ? C.blueText : C.muted,
            }}
          >
            {o.label}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}
