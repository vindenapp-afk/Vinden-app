import { BRAND } from "../../brand/palette";
import { T } from "../../brand/tokens";
import type { ReactNode } from "react";
import {
  Pressable,
  ScrollView,
  useWindowDimensions,
  Text,
  TextInput,
  View,
  type TextInputProps,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { router } from "expo-router";
import { FIcon } from "../../components/FIcon";
import { QueryBoundary } from "../../components/QueryBoundary";
export function SettingsBoundary({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <QueryBoundary
      pending={
        <SettingsPage title={title}>
          <SettingsHint>Loading settings...</SettingsHint>
        </SettingsPage>
      }
      fallback={(error, reset) => (
        <SettingsPage title={title}>
          <SettingsHint error>
            {error instanceof Error
              ? error.message
              : "Could not load settings."}
          </SettingsHint>
          <SettingsAction label="Try again" onPress={reset} />
        </SettingsPage>
      )}
    >
      {children}
    </QueryBoundary>
  );
}
export const S = {
  dark: T.ink,
  muted: T.ink3,
  blue: BRAND.blue,
  line: T.line,
};
export function SettingsPage({
  title,
  children,
  onSave,
  disabled,
  busy,
}: {
  title: string;
  children: ReactNode;
  onSave?: () => void;
  disabled?: boolean;
  busy?: boolean;
}) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  return (
    <View style={{ flex: 1, backgroundColor: "white" }}>
      <View
        style={{
          paddingTop: insets.top,
          borderBottomWidth: 1,
          borderColor: S.line,
        }}
      >
        <View
          style={{
            minHeight: 64,
            paddingHorizontal: 12,
            flexDirection: "row",
            alignItems: "center",
            gap: 4,
          }}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close settings"
            disabled={busy}
            onPress={() =>
              router.canGoBack() ? router.back() : router.replace("/settings")
            }
            style={{
              width: 44,
              height: 44,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <FIcon name="close" size={24} color={S.dark} />
          </Pressable>
          <Text
            adjustsFontSizeToFit
            minimumFontScale={0.8}
            numberOfLines={1}
            style={{
              flex: 1,
              textAlign: "center",
              fontFamily: "Graphik-Medium",
              fontSize: title.length > 18 ? (width < 360 ? 14 : 17) : 20,
              color: S.dark,
            }}
          >
            {title}
          </Text>
          {onSave ? (
            <SettingsAction
              label={busy ? "Saving..." : "Update"}
              onPress={onSave}
              disabled={disabled || busy}
            />
          ) : (
            <View style={{ width: 44 }} />
          )}
        </View>
      </View>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{
          padding: 16,
          paddingTop: 24,
          paddingBottom: Math.max(32, insets.bottom + 20),
          gap: 28,
        }}
      >
        {children}
      </ScrollView>
    </View>
  );
}
export function SettingsAction({
  label,
  onPress,
  disabled,
  danger,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  danger?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={{
        minHeight: 44,
        alignSelf: "flex-start",
        justifyContent: "center",
        borderRadius: 6,
        paddingHorizontal: 14,
        backgroundColor: disabled ? "#efeff3" : danger ? "#ffebee" : "#edf2ff",
      }}
    >
      <Text
        style={{
          fontFamily: "Graphik-Medium",
          fontSize: 14,
          color: disabled ? "#999cab" : danger ? "#e82735" : S.blue,
        }}
      >
        {label}
      </Text>
    </Pressable>
  );
}
export function SettingsSection({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <View style={{ gap: 14 }}>
      <Text
        style={{ fontFamily: "Graphik-Medium", fontSize: 16, color: S.dark }}
      >
        {title}
      </Text>
      {children}
    </View>
  );
}
export function SettingsHint({
  children,
  error,
}: {
  children: ReactNode;
  error?: boolean;
}) {
  return (
    <Text
      accessibilityLiveRegion="polite"
      style={{
        fontFamily: "Graphik-Regular",
        fontSize: 13,
        lineHeight: 20,
        color: error ? "#d52735" : S.muted,
      }}
    >
      {children}
    </Text>
  );
}
export function SettingsField(props: TextInputProps) {
  return (
    <TextInput
      {...props}
      placeholderTextColor={S.muted}
      style={{
        minHeight: 44,
        borderWidth: 1,
        borderColor: S.line,
        borderRadius: 6,
        paddingHorizontal: 16,
        paddingVertical: 10,
        fontFamily: "Graphik-Regular",
        fontSize: 16,
        color: S.dark,
        backgroundColor: "white",
      }}
    />
  );
}
export function SettingsToggle({
  label,
  checked,
  onChange,
  disabled,
}: {
  label: string;
  checked: boolean;
  onChange: (value: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <View
      style={{
        minHeight: 44,
        flexDirection: "row",
        gap: 12,
        alignItems: "center",
        opacity: disabled ? 0.5 : 1,
      }}
    >
      <Pressable
        accessibilityRole="switch"
        accessibilityLabel={label}
        aria-checked={checked}
        aria-disabled={!!disabled}
        accessibilityState={{ checked, disabled: !!disabled }}
        disabled={disabled}
        onPress={() => onChange(!checked)}
        style={{ minWidth: 46, height: 44, justifyContent: "center" }}
      >
        <View
          style={{
            width: 44,
            height: 26,
            borderRadius: 8,
            borderWidth: 1,
            borderColor: checked ? "#b9cafc" : "#c6c9d4",
            backgroundColor: checked ? "#b9cafc" : "#efeff3",
            padding: 1,
            alignItems: checked ? "flex-end" : "flex-start",
          }}
        >
          <View
            style={{
              width: 22,
              height: 22,
              borderRadius: 8,
              backgroundColor: checked ? S.blue : "white",
              borderWidth: 1,
              borderColor: checked ? S.blue : "#c6c9d4",
            }}
          />
        </View>
      </Pressable>
      <Text
        style={{
          flex: 1,
          color: S.dark,
          fontFamily: "Graphik-Regular",
          fontSize: 16,
        }}
      >
        {label}
      </Text>
    </View>
  );
}
