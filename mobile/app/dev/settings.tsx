import { useLocalSearchParams, Redirect } from "expo-router";
import { ScrollView, View } from "react-native";
import { Text } from "@hatch/ui";
import { Header, Label, C } from "../../src/features/communities/communityUi";
const sections: Record<string, { title: string; rows: [string, string][] }> = {
  integrations: {
    title: "Integrations",
    rows: [
      ["Google Calendar", "Connect your calendar"],
      ["GitHub", "Show your projects"],
      ["LinkedIn", "Connect your professional profile"],
    ],
  },
  feed: {
    title: "Communities & Feed",
    rows: [
      ["Feed preferences", "Choose what you see"],
      ["Muted communities", "Manage community updates"],
    ],
  },
  security: {
    title: "Security & Access",
    rows: [
      ["Password", "Change your password"],
      ["Active sessions", "Manage your devices"],
      ["Two-factor authentication", "Add another layer of security"],
    ],
  },
  campus: {
    title: "Campus Representative",
    rows: [
      ["Represent your campus", "Help your community grow"],
      ["Your progress", "Applications and programme details"],
    ],
  },
  billing: {
    title: "Billing & Payments",
    rows: [
      ["Your plan", "Free"],
      ["Payment methods", "No payment methods added"],
      ["Billing history", "No payments yet"],
    ],
  },
  advanced: {
    title: "Advanced",
    rows: [
      ["App preferences", "Personalise your experience"],
      ["Storage", "Manage app storage"],
    ],
  },
};
export default function SettingsPreview() {
  const { section } = useLocalSearchParams<{ section: string }>();
  if (!__DEV__) return <Redirect href="/settings" />;
  const s = sections[section ?? "advanced"] ?? sections.advanced;
  return (
    <View style={{ flex: 1, backgroundColor: "white" }}>
      <Header title={s.title} fallback="/settings" />
      <ScrollView>
        <View
          style={{
            margin: 16,
            padding: 12,
            borderRadius: 8,
            backgroundColor: C.gray,
          }}
        >
          <Label size={14}>Design preview · sample content</Label>
          <Text
            style={{
              fontSize: 14,
              lineHeight: 21,
              color: C.muted,
              marginTop: 4,
            }}
          >
            This section is not available yet. These rows show the planned
            layout.
          </Text>
        </View>
        {s.rows.map(([title, desc]) => (
          <View
            key={title}
            style={{
              padding: 16,
              gap: 8,
              borderBottomWidth: 1,
              borderBottomColor: C.line,
            }}
          >
            <Label>{title}</Label>
            <Text style={{ fontSize: 14, lineHeight: 21, color: C.muted }}>
              {desc}
            </Text>
          </View>
        ))}
      </ScrollView>
    </View>
  );
}
