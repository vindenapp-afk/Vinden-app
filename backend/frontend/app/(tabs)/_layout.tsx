/**
 * Bottom tab bar (Figma 3901:3074 "Main Navigator/Individual"): Home · Events · Community ·
 * Work · Jobs, active in accent blue. Tab order is the `Tabs.Screen` declaration order —
 * route names, paths and deep links are unaffected by reordering. Profile is NOT a bottom
 * tab — it's the Home header avatar (route `/two`, hidden here via href:null).
 * Auth/onboarding routing preserved.
 */
import { SymbolView } from 'expo-symbols';
import { Tabs, Redirect, router } from 'expo-router';
import { useAuth } from '@clerk/clerk-expo';
import { useEffect, useState } from 'react';
import { useTheme } from '@shopify/restyle';
import type { Theme } from '@hatch/ui';
import { useApiClient } from '@/lib/api';

export default function TabLayout() {
  const theme = useTheme<Theme>();
  const { isSignedIn, isLoaded } = useAuth();
  const api = useApiClient();
  const [isRoutingChecked, setIsRoutingChecked] = useState(false);

  useEffect(() => {
    if (isSignedIn) {
      // Execute routing decision logic (arch §6.2)
      api
        .get('/auth/me')
        .then((decision) => {
          if (decision.route === 'onboarding') {
            router.replace('/onboarding');
          } else {
            setIsRoutingChecked(true);
          }
        })
        .catch((err) => {
          console.error('Failed to get routing decision:', err);
          if (err.isRedirect && err.redirect) {
            router.replace(err.redirect);
          } else {
            setIsRoutingChecked(true);
          }
        });
    }
  }, [isSignedIn, api]);

  if (!isLoaded || (isSignedIn && !isRoutingChecked)) {
    return null;
  }

  if (!isSignedIn) {
    return <Redirect href="/sign-in" />;
  }

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: theme.colors.accent,
        tabBarInactiveTintColor: theme.colors.textMuted,
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Home',
          tabBarIcon: ({ color }) => <SymbolView name="house.fill" tintColor={color} size={26} />,
        }}
      />
      <Tabs.Screen
        name="events"
        options={{
          title: 'Events',
          tabBarIcon: ({ color }) => <SymbolView name="calendar" tintColor={color} size={26} />,
        }}
      />
      <Tabs.Screen
        name="community"
        options={{
          title: 'Community',
          tabBarIcon: ({ color }) => (
            <SymbolView name="person.2.fill" tintColor={color} size={26} />
          ),
        }}
      />
      <Tabs.Screen
        name="work"
        options={{
          title: 'Work',
          tabBarIcon: ({ color }) => (
            <SymbolView name="briefcase.fill" tintColor={color} size={26} />
          ),
        }}
      />
      <Tabs.Screen
        name="jobs"
        options={{
          title: 'Jobs',
          tabBarIcon: ({ color }) => <SymbolView name="bag.fill" tintColor={color} size={26} />,
        }}
      />
      {/* Profile — reachable from the Home header avatar, hidden from the tab bar */}
      <Tabs.Screen name="two" options={{ href: null }} />
    </Tabs>
  );
}
