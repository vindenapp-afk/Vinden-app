import { useState, type ReactNode } from "react";
import { Image, Pressable, View } from "react-native";
import { Text } from "../../ui";
import { CircleAvatar } from "../home/homeUi";
import { FIcon } from "../../components/FIcon";
import { C, Label, Field } from "../communities/communityUi";
export {
  C,
  Label,
  Field,
  Header,
  GlyphButton,
  Pill,
  Notice,
  SearchField,
} from "../communities/communityUi";
export function Copy({
  children,
  muted = false,
}: {
  children: ReactNode;
  muted?: boolean;
}) {
  return (
    <Text
      style={{ fontSize: 14, lineHeight: 21, color: muted ? C.muted : C.dark }}
    >
      {children}
    </Text>
  );
}
export function Section({
  title,
  children,
  right,
}: {
  title: string;
  children: ReactNode;
  right?: ReactNode;
}) {
  return (
    <View style={{ gap: 12 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        <View style={{ flex: 1 }}>
          <Label>{title}</Label>
        </View>
        {right}
      </View>
      {children}
    </View>
  );
}
export function ReadMore({
  text,
  lines = 4,
}: {
  text: string;
  lines?: number;
}) {
  const [expanded, setExpanded] = useState(false);
  return (
    <View style={{ gap: 4 }}>
      <Text
        numberOfLines={expanded ? undefined : lines}
        style={{ fontSize: 14, lineHeight: 21, color: C.dark }}
      >
        {text}
      </Text>
      {text.length > 180 ? (
        <Pressable
          hitSlop={{ top: 12, bottom: 12 }}
          accessibilityRole="button"
          accessibilityLabel={expanded ? "Read less" : "Read more"}
          onPress={() => setExpanded(!expanded)}
          style={{
            flexDirection: "row",
            gap: 6,
            alignItems: "center",
            alignSelf: "flex-end",
          }}
        >
          <Label size={14}>{expanded ? "Read less" : "Read more"}</Label>
          <FIcon
            name={expanded ? "chevronDown" : "arrowDown"}
            size={18}
            color={C.dark}
          />
        </Pressable>
      ) : null}
    </View>
  );
}
export function ProfileCover({
  user,
  children,
}: {
  user: any;
  children?: ReactNode;
}) {
  return (
    <View style={{ height: 96, backgroundColor: C.gray }}>
      {user.coverImageUrl ? (
        <Image
          accessibilityLabel="Profile cover"
          source={{ uri: user.coverImageUrl }}
          style={{ width: "100%", height: 96 }}
          resizeMode="cover"
        />
      ) : null}
      {children}
      <View
        style={{
          position: "absolute",
          left: 16,
          bottom: -32,
          borderRadius: 6,
          borderWidth: 3,
          borderColor: "white",
        }}
      >
        <CircleAvatar
          uri={user.avatarUrl}
          name={
            [user.firstName, user.lastName].filter(Boolean).join(" ") ||
            user.username
          }
          size={64}
        />
      </View>
    </View>
  );
}
export function RecordLogo({ name, url }: { name: string; url?: string }) {
  return (
    <View
      style={{
        width: 40,
        height: 40,
        borderRadius: 8,
        backgroundColor: C.gray,
        alignItems: "center",
        justifyContent: "center",
        overflow: "hidden",
      }}
    >
      {url ? (
        <Image source={{ uri: url }} style={{ width: 40, height: 40 }} />
      ) : (
        <Label size={14}>
          {name
            .trim()
            .split(/\s+/)
            .map((s) => s[0])
            .slice(0, 2)
            .join("")
            .toUpperCase() || "—"}
        </Label>
      )}
    </View>
  );
}
export function ProfileChips({
  items,
  selected,
  onSelect,
  disabled = false,
}: {
  items: string[];
  selected?: string[];
  onSelect?: (value: string) => void;
  disabled?: boolean;
}) {
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
      {items.map((s) => (
        <Pressable
          key={s}
          accessibilityRole={onSelect ? "button" : undefined}
          accessibilityLabel={s}
          accessibilityState={{ selected: selected?.includes(s), disabled }}
          disabled={!onSelect || disabled}
          onPress={() => onSelect?.(s)}
          style={{
            borderRadius: 6,
            paddingHorizontal: 10,
            paddingVertical: 4,
            borderWidth: 1,
            borderColor: selected?.includes(s) ? "#9aafff" : C.line,
            backgroundColor: selected?.includes(s) ? C.chipBlueBg : C.gray,
            opacity: disabled ? 0.6 : 1,
          }}
        >
          <Text
            style={{
              fontSize: 14,
              lineHeight: 20,
              color: selected?.includes(s) ? C.blueText : C.muted,
            }}
          >
            {s}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}
export function FormField({
  label,
  value,
  onChange,
  maxLength,
  multiline = false,
  hint,
  editable = true,
  placeholder,
}: {
  label: string;
  value: string;
  onChange?: (s: string) => void;
  maxLength?: number;
  multiline?: boolean;
  hint?: string;
  editable?: boolean;
  placeholder?: string;
}) {
  return (
    <View style={{ gap: 8 }}>
      <Label>{label}</Label>
      <Field
        accessibilityLabel={label}
        value={value}
        onChangeText={onChange}
        maxLength={maxLength}
        multiline={multiline}
        editable={editable}
        placeholder={placeholder}
        style={
          multiline ? { minHeight: label === "About Me" ? 144 : 80 } : undefined
        }
      />
      {multiline && maxLength ? (
        <Text
          style={{
            fontSize: 12,
            lineHeight: 18,
            color: C.muted,
            textAlign: "right",
          }}
        >
          {value.length}/{maxLength}
        </Text>
      ) : null}
      {hint ? <Copy muted>{hint}</Copy> : null}
    </View>
  );
}
