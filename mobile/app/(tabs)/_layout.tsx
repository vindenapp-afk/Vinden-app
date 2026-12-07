import { T } from "../../src/brand/tokens";
﻿import type { ComponentProps } from "react";
import { Pressable, useWindowDimensions } from "react-native";
import { Text } from "../../src/ui";
import { Tabs } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { FIcon } from "../../src/components/FIcon";
import type { FigmaIconName } from "../../src/components/figmaIcons.generated";

// Bottom tabs: Work, Community, Jobs. Work (the works feed) is the landing tab.
// Profile is NOT a tab: it opens from the avatar in the Work tab's AppHeader.
// Measured (pt): 53pt bar (+ safe area), icon 26, 13pt Medium label.
const TABS: {
  name: string;
  title: string;
  icon: FigmaIconName;
  activeIcon?: FigmaIconName;
}[] = [
  { name: "work", title: "Work", icon: "briefcase", activeIcon: "workActive" },
  {
    name: "community",
    title: "Community",
    icon: "people",
    activeIcon: "audience",
  },
  { name: "jobs", title: "Jobs", icon: "jobs", activeIcon: "jobsActive" },
];

const ACTIVE = T.ink;
const INACTIVE = T.ink3;

export default function TabsLayout() {
  const insets = useSafeAreaInsets();
  const { width, fontScale } = useWindowDimensions();
  const availableWidth = Math.min(width, 393);
  const labelSize = availableWidth < 350 ? 10 : 11;
  const barHeight = Math.max(
    50,
    34 + Math.ceil(14 * Math.min(fontScale, 1.25)),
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
          borderTopColor: T.line,
          borderTopWidth: 1,
        },
        tabBarButton: ({ style, ref, ...props }) => (
          <Pressable
            {...props}
            ref={ref as ComponentProps<typeof Pressable>["ref"]}
            style={[style, { padding: 0 }]}
          />
        ),
        tabBarIconStyle: { height: 22, flexShrink: 0 },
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
                  color: String(color),
                  marginTop: 2,
                }}
              >
                {t.title}
              </Text>
            ),
            tabBarIcon: ({ focused, color }) => (
              <FIcon
                name={focused && t.activeIcon ? t.activeIcon : t.icon}
                size={22}
                color={String(color)}
              />
            ),
          }}
        />
      ))}
    </Tabs>
  );
}
