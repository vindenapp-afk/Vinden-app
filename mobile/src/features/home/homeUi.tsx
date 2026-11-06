import { BRAND } from "../../brand/palette";
import { T } from "../../brand/tokens";
import { useState } from "react";
import { Image, View } from "react-native";
import { Text } from "@hatch/ui";

/** Colours/measures shared by the Home screens (Figma: Home/* frames, 393pt wide @2x). */
export const HOME = {
  side: 16,
  dark: T.ink,
  muted: T.ink3,
  blue: BRAND.blue,
  blueText: T.accentInk,
  chipBlueBg: T.accentSoft,
  chipGrayBg: T.fill,
  line: T.line,
} as const;

/** Round avatar: image when it loads, otherwise initials on a colour. */
export function CircleAvatar({
  uri,
  name,
  color = "#334155",
  size,
}: {
  uri?: string | null;
  name?: string;
  color?: string;
  size: number;
}) {
  const [failedUri, setFailedUri] = useState<string | null>(null);
  const initials =
    (name ?? "")
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .map((s) => s[0])
      .slice(0, 2)
      .join("")
      .toUpperCase() || "?";
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        overflow: "hidden",
        backgroundColor: color,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      {uri && uri !== failedUri ? (
        <Image
          source={{ uri }}
          onError={() => setFailedUri(uri)}
          style={{ width: size, height: size }}
        />
      ) : (
        <Text
          style={{
            fontSize: size * 0.38,
            fontFamily: "Graphik-Medium",
            color: "#ffffff",
          }}
        >
          {initials}
        </Text>
      )}
    </View>
  );
}
