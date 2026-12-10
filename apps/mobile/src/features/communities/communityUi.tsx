import type { ReactNode } from "react";
import {
  Image,
  Platform,
  Pressable,
  TextInput,
  View,
  type TextInputProps,
  useWindowDimensions,
} from "react-native";
import { Text } from "../../ui";
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { FIcon } from "../../components/FIcon";
import type { FigmaIconName } from "../../components/figmaIcons.generated";
import { CircleAvatar, HOME } from "../home/homeUi";
import { T } from "../../brand/tokens";
export const C = { ...HOME, line: T.line, gray: T.fill, red: T.danger };
export function Label({
  children,
  size = 16,
  color = C.dark,
  numberOfLines,
}: {
  children: ReactNode;
  size?: number;
  color?: string;
  numberOfLines?: number;
}) {
  return (
    <Text
      numberOfLines={numberOfLines}
      style={{
        fontSize: size > 16 ? size - 2 : size,
        lineHeight: (size > 16 ? size - 2 : size) + 6,
        fontFamily: "Graphik-Medium",
        letterSpacing: size >= 18 ? -0.2 : 0,
        color,
      }}
    >
      {children}
    </Text>
  );
}
export function Pill({
  label,
  onPress,
  disabled,
  tone = "blue",
  accessibilityLabel,
}: {
  label: string;
  accessibilityLabel?: string;
  onPress: () => void;
  disabled?: boolean;
  tone?: "blue" | "soft" | "gray" | "red";
}) {
  const bg =
    disabled || tone === "gray"
      ? C.gray
      : tone === "red"
        ? "#ffebee"
        : tone === "soft"
          ? C.chipBlueBg
          : C.blue;
  return (
    <Pressable
      hitSlop={{ top: 5, bottom: 5 }}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel || label}
      disabled={disabled}
      onPress={onPress}
      style={{
        minHeight: 34,
        borderRadius: T.r2,
        paddingHorizontal: 14,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: bg,
      }}
    >
      <Text
        style={{
          fontSize: 13,
          lineHeight: 18,
          fontFamily: "Graphik-Medium",
          color: disabled
            ? C.muted
            : tone === "red"
              ? C.red
              : tone === "gray"
                ? T.ink2
                : tone === "soft"
                  ? C.blueText
                  : "#ffffff",
        }}
      >
        {label}
      </Text>
    </Pressable>
  );
}
export function GlyphButton({
  name,
  label,
  onPress,
  blue = false,
  soft = false,
}: {
  name: FigmaIconName;
  label: string;
  onPress: () => void;
  blue?: boolean;
  soft?: boolean;
}) {
  return (
    <Pressable
      hitSlop={6}
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={{
        width: 32,
        height: 32,
        borderRadius: T.r2,
        backgroundColor: soft ? C.chipBlueBg : blue ? C.blue : C.gray,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <FIcon
        name={name}
        size={name === "edit" ? 18 : 22}
        color={soft ? C.blueText : blue ? "#ffffff" : C.dark}
      />
    </Pressable>
  );
}
export function Header({
  title,
  right,
  close = false,
  fallback = "/(tabs)/community",
}: {
  title: string;
  right?: ReactNode;
  close?: boolean;
  fallback?: string;
}) {
  const i = useSafeAreaInsets();
  return (
    <View style={{ paddingTop: i.top, backgroundColor: "#fff" }}>
      <View
        style={{
          minHeight: 46,
          paddingHorizontal: 12,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          borderBottomWidth: 1,
          borderBottomColor: C.line,
          gap: 12,
        }}
      >
        <Pressable
          hitSlop={6}
          accessibilityRole="button"
          accessibilityLabel={close ? "Close" : "Back"}
          onPress={() =>
            router.canGoBack() ? router.back() : router.replace(fallback as any)
          }
          style={{ width: 32, height: 32, justifyContent: "center" }}
        >
          <FIcon
            name={close ? "close" : "arrowLeft"}
            size={22}
            color={C.dark}
          />
        </Pressable>
        <View style={{ flex: 1, alignItems: "center" }}>
          <Text
            numberOfLines={1}
            style={{
              fontSize: 16,
              lineHeight: 22,
              fontFamily: "Graphik-Medium",
              color: C.dark,
            }}
          >
            {title}
          </Text>
        </View>
        {right || <View style={{ width: 32 }} />}
      </View>
    </View>
  );
}
export function Field(props: TextInputProps) {
  return (
    <TextInput
      placeholderTextColor={C.muted}
      {...props}
      style={[
        {
          minHeight: props.multiline ? 88 : 40,
          height: props.multiline ? undefined : 40,
          borderWidth: 1,
          borderColor: C.line,
          borderRadius: T.r2,
          paddingHorizontal: 12,
          paddingVertical: 8,
          fontSize: 15,
          lineHeight: 22,
          fontFamily: "Graphik-Regular",
          color: C.dark,
          textAlignVertical: "top",
          outlineColor: "transparent",
        },
        props.style,
      ]}
    />
  );
}
export function SearchField({
  value,
  onChangeText,
  label = "Search",
}: {
  value: string;
  onChangeText: (v: string) => void;
  label?: string;
}) {
  return (
    <View
      style={{
        height: 38,
        borderWidth: 1,
        borderColor: C.line,
        borderRadius: T.r2,
        backgroundColor: T.surface2,
        paddingHorizontal: 12,
        flexDirection: "row",
        alignItems: "center",
        gap: 8,
      }}
    >
      <FIcon name="search" size={18} color={C.muted} />
      <TextInput
        accessibilityLabel={label}
        placeholder={label}
        placeholderTextColor={C.muted}
        value={value}
        onChangeText={onChangeText}
        style={{
          flex: 1,
          minWidth: 0,
          borderWidth: 0,
          outlineColor: "transparent",
          fontFamily: "Graphik-Regular",
          fontSize: 14,
          color: C.dark,
        }}
      />
    </View>
  );
}
export function Chips({
  options,
  selected,
  onSelect,
}: {
  options: { key: string; label: string }[];
  selected: string[];
  onSelect: (key: string) => void;
}) {
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
      {options.map((o) => (
        <Pressable
          key={o.key}
          accessibilityRole="button"
          accessibilityLabel={o.label}
          accessibilityState={{ selected: selected.includes(o.key) }}
          onPress={() => onSelect(o.key)}
          style={{
            borderWidth: 1,
            borderColor: selected.includes(o.key) ? T.ink : C.line,
            backgroundColor: selected.includes(o.key) ? T.ink : T.surface,
            borderRadius: T.r2,
            paddingHorizontal: 10,
            minHeight: 30,
            justifyContent: "center",
          }}
        >
          <Text
            style={{
              fontSize: 13,
              fontFamily: "Graphik-Medium",
              color: selected.includes(o.key) ? "#ffffff" : T.ink2,
            }}
          >
            {o.label}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}
export function Notice({
  message,
  error = false,
}: {
  message: string;
  error?: boolean;
}) {
  if (!message) return null;
  return (
    <Text
      accessibilityRole={error ? "alert" : undefined}
      style={{
        paddingVertical: 8,
        fontSize: 14,
        lineHeight: 21,
        color: error ? C.red : C.muted,
      }}
    >
      {message}
    </Text>
  );
}
export function MemberRow({
  member,
  right,
  onPress,
}: {
  member: any;
  right?: ReactNode;
  onPress?: () => void;
}) {
  return (
    <Pressable
      disabled={!onPress}
      onPress={onPress}
      style={{
        minHeight: 64,
        padding: 12,
        borderWidth: 1,
        borderColor: C.line,
        borderRadius: 8,
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
      }}
    >
      <CircleAvatar uri={member.avatarUrl} name={member.name} size={40} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text
          numberOfLines={1}
          style={{
            fontSize: 16,
            lineHeight: 22,
            fontFamily: "Graphik-Medium",
            color: C.dark,
          }}
        >
          {member.name}
        </Text>
        <Text
          numberOfLines={1}
          style={{ fontSize: 13, lineHeight: 20, color: C.muted }}
        >
          {member.headline || member.roleLabel}
        </Text>
      </View>
      {right}
    </Pressable>
  );
}
export function RoleBadge({ role }: { role: string }) {
  const bg =
    role === "admin" ? "#e4f3ff" : role === "moderator" ? "#fff0da" : "#e8f7e9";
  return (
    <View
      style={{
        backgroundColor: bg,
        borderRadius: 8,
        paddingHorizontal: 8,
        paddingVertical: 4,
      }}
    >
      <Text
        style={{
          fontSize: 14,
          color:
            role === "admin"
              ? "#2c588e"
              : role === "moderator"
                ? "#86532e"
                : "#466b49",
          textTransform: "capitalize",
        }}
      >
        {role}
      </Text>
    </View>
  );
}
export function CommunityArt({
  community,
  detail = false,
}: {
  community: any;
  detail?: boolean;
}) {
  const { width: windowWidth } = useWindowDimensions();
  const width =
    Platform.OS === "web" ? Math.min(windowWidth, 393) : windowWidth;
  const key = (community.name + " " + (community.category || "")).toLowerCase();
  const source = detail
    ? require("../../../assets/communities/detail-cover.png")
    : key.includes("design")
      ? require("../../../assets/onboarding/communities/design-circle-header.png")
      : key.includes("freelan")
        ? require("../../../assets/onboarding/communities/freelancers-network-header.png")
        : key.includes("career") || key.includes("student")
          ? require("../../../assets/onboarding/communities/career-launchpad-header.png")
          : key.includes("content") || key.includes("writ")
            ? require("../../../assets/onboarding/communities/content-creators-header.png")
            : key.includes("tech")
              ? require("../../../assets/onboarding/communities/tech-builders-header.png")
              : require("../../../assets/onboarding/communities/founders-club-header.png");
  const frameWidth = detail ? width : width - 32;
  const height = community.coverUrl
    ? 100
    : detail
      ? (width * 276) / 786
      : (frameWidth * 198) / 521;
  return (
    <View style={{ height }}>
      <Image
        accessibilityLabel="Community cover"
        source={community.coverUrl ? { uri: community.coverUrl } : source}
        style={{ width: "100%", height }}
        resizeMode="cover"
      />
      {!community.coverUrl && community.profileUrl ? (
        <View
          accessibilityLabel="Community profile icon"
          style={{
            position: "absolute",
            left: detail ? (width * 32) / 786 : (frameWidth * 20) / 521,
            top: detail ? (width * 148) / 786 : (frameWidth * 101) / 521,
          }}
        >
          <CircleAvatar
            uri={community.profileUrl}
            name={community.name}
            size={detail ? (width * 128) / 786 : (frameWidth * 96) / 521}
          />
        </View>
      ) : null}
    </View>
  );
}

export function CommunityAvatar({
  community,
  size = 64,
}: {
  community: any;
  size?: number;
}) {
  return (
    <CircleAvatar
      uri={community.profileUrl}
      name={community.name}
      size={size}
      color={community.coverColor || "#f5dbed"}
    />
  );
}

export function CommunityToast({ message }: { message: string }) {
  return message ? (
    <View
      pointerEvents="none"
      style={{
        position: "absolute",
        left: 16,
        right: 16,
        bottom: 20,
        borderRadius: 8,
        backgroundColor: "#202b37",
        padding: 16,
      }}
    >
      <Text style={{ fontSize: 16, lineHeight: 24, color: "#fff" }}>
        {message}
      </Text>
    </View>
  ) : null;
}
