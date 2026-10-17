import { BRAND } from "../../src/brand/palette";
﻿import type { ComponentProps } from "react";
import { Pressable, useWindowDimensions } from "react-native";
import { Text } from "@hatch/ui";
import { Tabs } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { FIcon } from "../../src/components/FIcon";
import type { FigmaIconName } from "../../src/components/figmaIcons.generated";

// 5 tabs as in Figma's bottom nav: Home, Community, Events, Work, Jobs. Profile
// is NOT a tab — it is reached from the avatar on the Home header.
// Measured (pt): 53pt bar (+ safe area), icon 26, 13pt Medium label; active is
// brand blue with a solid Home glyph, inactive is grey (#8b8d98).
const TABS: {
  name: string;
  title: string;
  icon: FigmaIconName;
  activeIcon?: FigmaIconName;
}[] = [
  { name: "home", title: "Home", icon: "homeOutline", activeIcon: "homeSolid" },
  {
    name: "community",
    title: "Community",
    icon: "people",
    activeIcon: "audience",
  },
  {
    name: "events",
    title: "Events",
    icon: "events",
    activeIcon: "eventsActive",
  },
  { name: "work", title: "Work", icon: "briefcase", activeIcon: "workActive" },
  { name: "jobs", title: "Jobs", icon: "jobs", activeIcon: "jobsActive" },
];

const ACTIVE = BRAND.blue;
const INACTIVE = "#6b6e7a";

export default function TabsLayout() {
  const insets = useSafeAreaInsets();
  const { width, fontScale } = useWindowDimensions();
  const availableWidth = Math.min(width, 393);
  const labelSize = availableWidth < 350 ? 11 : availableWidth < 390 ? 12 : 13;
  const barHeight = Math.max(
    53,
    36 + Math.ceil(16 * Math.min(fontScale, 1.25)),
  );
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: ACTIVE,
        tabBarInactiveTintColor: INACTIVE,
        tabBarStyle: {
          height: barHeight + insets.bottom,
          paddingTop: 8,
          paddingBottom: insets.bottom,
          backgroundColor: "#ffffff",
          borderTopColor: "#ececf0",
          borderTopWidth: 1,
        },
        tabBarButton: ({ style, ref, ...props }) => (
          <Pressable
            {...props}
            ref={ref as ComponentProps<typeof Pressable>["ref"]}
            style={[style, { padding: 0 }]}
          />
        ),
        tabBarIconStyle: { height: 26, flexShrink: 0 },
        tabBarLabelStyle: {
          fontSize: 13,
          lineHeight: 16,
          fontFamily: "Graphik-Medium",
          marginTop: 2,
          flexShrink: 0,
        },
      }}
    >
      {TABS.map((t) => (
        <Tabs.Screen
          key={t.name}
          name={t.name}
          options={{
            title: t.title,
            tabBarLabel: ({ color }) => (
              <Text
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.85}
                maxFontSizeMultiplier={1.25}
                style={{
                  width: "100%",
                  textAlign: "center",
                  fontSize: labelSize,
                  lineHeight: 16,
                  fontFamily: "Graphik-Medium",
                  color,
                  marginTop: 2,
                }}
              >
                {t.title}
              </Text>
            ),
            tabBarIcon: ({ focused, color }) => (
              <FIcon
                name={focused && t.activeIcon ? t.activeIcon : t.icon}
                size={26}
                color={String(color)}
              />
            ),
          }}
        />
      ))}
    </Tabs>
  );
}
