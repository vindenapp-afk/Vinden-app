import { useFonts } from 'expo-font';
import {
  DarkTheme,
  DefaultTheme,
  Stack,
  ThemeProvider,
  usePathname,
  useSegments,
} from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import 'react-native-reanimated';

import { HatchProvider } from '@hatch/ui';
import { ThemeModeProvider, useThemeMode } from '@/lib/theme/ThemeMode';

export {
  // Catch any errors thrown by the Layout component.
  ErrorBoundary,
} from 'expo-router';

export const unstable_settings = {
  // Ensure that reloading on `/modal` keeps a back button present.
  initialRouteName: '(tabs)',
};

// Prevent the splash screen from auto-hiding before asset loading is complete.
SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const [loaded, error] = useFonts({
    SpaceMono: require('../assets/fonts/SpaceMono-Regular.ttf'),
  });

  // Expo Router uses Error Boundaries to catch errors in the navigation tree.
  useEffect(() => {
    if (error) throw error;
  }, [error]);

  useEffect(() => {
    if (loaded) {
      SplashScreen.hideAsync();
    }
  }, [loaded]);

  if (!loaded) {
    return null;
  }

  return (
    <ThemeModeProvider>
      <RootLayoutNav />
    </ThemeModeProvider>
  );
}

import { ClerkProvider } from '@clerk/clerk-expo';
import { tokenCache } from '../lib/tokenCache';
import { usePushRegistration } from '../lib/push';
import { SocketProvider } from '../lib/socket';

const publishableKey = process.env.EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY!;

if (!publishableKey) {
  throw new Error('Missing EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY in .env');
}

/**
 * Registers this device for push once signed in (PUT /devices). Lives inside
 * ClerkProvider because it needs the session; a no-op in Expo Go, which has no
 * remote push.
 */
function PushRegistrar() {
  usePushRegistration();
  return null;
}

function RootLayoutNav() {
  const { resolved } = useThemeMode();
  const isDark = resolved === 'dark';

  // Navigation tracking — logs every route change so we can see which screen
  // is active (e.g. why sign-in lands on the not-found screen).
  const pathname = usePathname();
  const segments = useSegments();
  useEffect(() => {
    console.log('[nav] pathname:', pathname, '| segments:', segments);
  }, [pathname, segments]);

  return (
    <ClerkProvider publishableKey={publishableKey} tokenCache={tokenCache}>
      <SocketProvider>
      <HatchProvider mode={resolved}>
        <ThemeProvider value={isDark ? DarkTheme : DefaultTheme}>
          <StatusBar style={isDark ? 'light' : 'dark'} />
          <PushRegistrar />
          <Stack>
            <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
            <Stack.Screen name="(auth)" options={{ headerShown: false }} />
            <Stack.Screen name="oauth-native-callback" options={{ headerShown: false }} />
            <Stack.Screen name="onboarding" options={{ headerShown: false }} />
            <Stack.Screen name="modal" options={{ presentation: 'modal' }} />
            <Stack.Screen name="compose" options={{ presentation: 'modal' }} />
            <Stack.Screen name="blog" options={{ presentation: 'modal' }} />
            <Stack.Screen
              name="create"
              options={{ presentation: 'transparentModal', animation: 'fade' }}
            />
            <Stack.Screen name="search" options={{ headerShown: false }} />
            <Stack.Screen name="send" options={{ headerShown: false }} />
            <Stack.Screen name="community/[id]" options={{ headerShown: false }} />
            <Stack.Screen name="community/new" options={{ presentation: 'modal' }} />
            <Stack.Screen name="community/manage" options={{ headerShown: false }} />
            <Stack.Screen name="community/invite" options={{ headerShown: false }} />
            <Stack.Screen name="community/roles" options={{ headerShown: false }} />
            <Stack.Screen name="settings/index" options={{ headerShown: false }} />
            <Stack.Screen name="settings/notifications" options={{ headerShown: false }} />
            <Stack.Screen name="settings/account" options={{ headerShown: false }} />
            <Stack.Screen name="settings/privacy" options={{ headerShown: false }} />
            <Stack.Screen name="settings/communities-feed" options={{ headerShown: false }} />
            <Stack.Screen name="settings/data-legal" options={{ headerShown: false }} />
            <Stack.Screen name="event/[id]" options={{ headerShown: false }} />
            <Stack.Screen name="event/new" options={{ presentation: 'modal' }} />
            <Stack.Screen name="event/edit/[id]" options={{ presentation: 'modal' }} />
            <Stack.Screen name="event/all" options={{ headerShown: false }} />
            <Stack.Screen name="work/[id]" options={{ headerShown: false }} />
            <Stack.Screen name="work/new" options={{ presentation: 'modal' }} />
            <Stack.Screen name="work/analytics" options={{ headerShown: false }} />
            <Stack.Screen name="work/manage" options={{ headerShown: false }} />
            <Stack.Screen name="job/[id]" options={{ headerShown: false }} />
            <Stack.Screen name="job/preferences" options={{ presentation: 'modal' }} />
            <Stack.Screen name="notifications" options={{ headerShown: false }} />
            <Stack.Screen name="messages" options={{ headerShown: false }} />
            <Stack.Screen name="messages/[id]" options={{ headerShown: false }} />
            <Stack.Screen name="messages/new" options={{ presentation: 'modal' }} />
            <Stack.Screen name="messages/info" options={{ headerShown: false }} />
            <Stack.Screen name="event/attendees" options={{ headerShown: false }} />
            <Stack.Screen name="sessions" options={{ headerShown: false }} />
            <Stack.Screen name="profile/[username]" options={{ headerShown: false }} />
            <Stack.Screen name="profile/edit" options={{ presentation: 'modal' }} />
            <Stack.Screen name="connections" options={{ headerShown: false }} />
            <Stack.Screen name="company/index" options={{ headerShown: false }} />
            <Stack.Screen name="company/[id]" options={{ headerShown: false }} />
            <Stack.Screen name="company/new" options={{ presentation: 'modal' }} />
            <Stack.Screen name="company/job-new" options={{ presentation: 'modal' }} />
            <Stack.Screen name="company/panel" options={{ headerShown: false }} />
            <Stack.Screen name="company/job" options={{ headerShown: false }} />
            <Stack.Screen name="company/applicants" options={{ headerShown: false }} />
            <Stack.Screen name="company/applicant" options={{ headerShown: false }} />
            <Stack.Screen name="company/interviews" options={{ headerShown: false }} />
            <Stack.Screen name="company/interview-schedule" options={{ presentation: 'modal' }} />
            <Stack.Screen
              name="post-options"
              options={{ presentation: 'transparentModal', animation: 'fade' }}
            />
            <Stack.Screen name="post/[id]" options={{ headerShown: false }} />
            <Stack.Screen
              name="post/[id]/comments"
              options={{ presentation: 'transparentModal', animation: 'fade' }}
            />
          </Stack>
        </ThemeProvider>
      </HatchProvider>
      </SocketProvider>
    </ClerkProvider>
  );
}
