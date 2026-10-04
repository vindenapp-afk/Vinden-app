import { Pressable, ScrollView, View } from "react-native";
import { router } from "expo-router";
import { useAuth } from "../../state/AuthProvider";
import { Header, Label, C } from "../communities/communityUi";
import { FIcon } from "../../components/FIcon";
import type { FigmaIconName } from "../../components/figmaIcons.generated";
const items: {
  label: string;
  icon: FigmaIconName;
  path: string;
  preview?: boolean;
}[] = [
  { label: "Company", icon: "company", path: "/company/new" },
  { label: "Account", icon: "user", path: "/settings/account" },
  { label: "Profile", icon: "profile", path: "/profile/edit" },
  { label: "Privacy & Visibility", icon: "privacy", path: "/settings/privacy" },
  { label: "Notifications", icon: "bell", path: "/settings/notifications" },
  {
    label: "Integrations",
    icon: "layers",
    path: "/dev/settings?section=integrations",
    preview: true,
  },
  {
    label: "Communities & Feed",
    icon: "people",
    path: "/dev/settings?section=feed",
    preview: true,
  },
  {
    label: "Security & Access",
    icon: "lock",
    path: "/dev/settings?section=security",
    preview: true,
  },
  {
    label: "Campus Representative",
    icon: "badge",
    path: "/dev/settings?section=campus",
    preview: true,
  },
  {
    label: "Data & Legal",
    icon: "communityFeed",
    path: "/settings/data-legal",
  },
  {
    label: "Billing & Payments",
    icon: "receipt",
    path: "/dev/settings?section=billing",
    preview: true,
  },
  {
    label: "Advanced",
    icon: "settings",
    path: "/dev/settings?section=advanced",
    preview: true,
  },
];
export default function SettingsScreen() {
  const { signOut } = useAuth();
  return (
    <View style={{ flex: 1, backgroundColor: "white" }}>
      <Header title="Settings" fallback="/(tabs)/home" />
      <ScrollView contentContainerStyle={{ paddingBottom: 24 }}>
        {items
          .filter((i) => !i.preview || __DEV__)
          .map((i) => (
            <Pressable
              key={i.label}
              accessibilityRole="button"
              accessibilityLabel={i.label}
              onPress={() => router.push(i.path as any)}
              style={{
                minHeight: 56,
                paddingHorizontal: 16,
                borderBottomWidth: 1,
                borderBottomColor: C.line,
                flexDirection: "row",
                gap: 14,
                alignItems: "center",
              }}
            >
              <FIcon name={i.icon} size={24} color={C.dark} />
              <View style={{ flex: 1 }}>
                <Label size={18}>{i.label}</Label>
              </View>
              <FIcon name="arrowRight" size={20} color={C.dark} />
            </Pressable>
          ))}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Sign out"
          onPress={signOut}
          style={{ padding: 20 }}
        >
          <Label color={C.red}>Sign out</Label>
        </Pressable>
      </ScrollView>
    </View>
  );
}
