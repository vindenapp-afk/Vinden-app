import { Redirect } from "expo-router";
import { ScrollView, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Icon, ICONS, Text, type IconName } from "@hatch/ui";
import { FIcon } from "../../src/components/FIcon";
import { FIGMA_ICONS, type FigmaIconName } from "../../src/components/figmaIcons.generated";
import { ActionIcon, ACTION_ICON_NAMES } from "../../src/components/ActionIcon";

/** Local diagnostic: exercises the same SVG components used by real screens. */
export default function IconGallery() {
  if (!__DEV__) return <Redirect href="/home" />;
  const groups = [
    {
      title: "Reference icons",
      names: Object.keys(FIGMA_ICONS),
      render: (name: string, color: string) => <FIcon name={name as FigmaIconName} color={color} />,
    },
    {
      title: "Shared UI icons",
      names: Object.keys(ICONS),
      render: (name: string, color: string) => <Icon name={name as IconName} size="lg" tint={color} />,
    },
    {
      title: "Post actions",
      names: ACTION_ICON_NAMES,
      render: (name: string, color: string) => <ActionIcon name={name as typeof ACTION_ICON_NAMES[number]} color={color} />,
    },
  ];
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "white" }}>
      <ScrollView contentContainerStyle={{ padding: 16, gap: 16 }}>
        <Text variant="heading">Icon rendering check</Text>
        <Text>Development only. Every symbol should appear on both backgrounds.</Text>
        {groups.map(group => (
          <View key={group.title} style={{ gap: 12 }}>
            <Text variant="body">{group.title} · {group.names.length}</Text>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
              {group.names.map(name => (
                <View key={name} testID={`icon-check-${group.title}-${name}`} style={{ width: 104, gap: 6 }}>
                  <View style={{ flexDirection: "row" }}>
                    {["white", "#111111"].map((backgroundColor, index) => (
                      <View key={backgroundColor} style={{ backgroundColor, width: 48, height: 48, alignItems: "center", justifyContent: "center" }}>
                        {group.render(name, index ? "#ffffff" : "#1c2024")}
                      </View>
                    ))}
                  </View>
                  <Text variant="caption">{name}</Text>
                </View>
              ))}
            </View>
          </View>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}
