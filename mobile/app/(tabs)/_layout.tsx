import { Tabs } from 'expo-router'
import { Icon, type IconName } from '@hatch/ui'

// 5 tabs matching Figma's bottom nav (same set frontend/src/components/BottomNav.jsx
// confirmed by inspecting both the Home and Work frames): Home, Community,
// Events, Work, Jobs. Profile is NOT a tab — it's reached via the avatar on
// the Home header (and the settings gear on the profile screen itself).
// TODO(M5): 'tag' is a placeholder for Work — @hatch/ui's icon set has no
// dedicated work/briefcase glyph yet (see design-system/INDEX.md's icon gap
// note); revisit once M5's screens are built. 'search' for Jobs is also a
// placeholder pending a briefcase-style icon.
const ICONS: Record<string, IconName> = {
  home: 'home',
  community: 'user',
  events: 'calendar',
  work: 'tag',
  jobs: 'search',
}

export default function TabsLayout() {
  return (
    <Tabs screenOptions={{ headerShown: false }}>
      {Object.entries(ICONS).map(([name, icon]) => (
        <Tabs.Screen
          key={name}
          name={name}
          options={{
            title: name.charAt(0).toUpperCase() + name.slice(1),
            tabBarIcon: ({ focused }) => <Icon name={icon} color={focused ? 'text' : 'textMuted'} />,
          }}
        />
      ))}
    </Tabs>
  )
}
