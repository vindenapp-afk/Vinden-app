import { Platform, View } from "react-native";
import { useEffect } from "react";
import { Redirect, Slot, usePathname } from "expo-router";
import { Box, Spinner } from "@hatch/ui";
import { useFonts } from "expo-font";
import * as SplashScreen from "expo-splash-screen";
import { Inter_400Regular } from "@expo-google-fonts/inter/400Regular";
import { Inter_500Medium } from "@expo-google-fonts/inter/500Medium";
import { Inter_600SemiBold } from "@expo-google-fonts/inter/600SemiBold";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { HatchProvider } from "@hatch/ui";
import { AuthProvider, useAuth } from "../src/state/AuthProvider";
import { ApiProvider } from "../src/state/ApiProvider";
import { SocketProvider } from "../src/realtime/SocketProvider";
import { ApiError } from "../src/services/ApiError";
import { AuthGate } from "../src/components/AuthGate";
import { SessionRecovery } from "../src/components/SessionRecovery";
import { PushRegistration } from "../src/state/PushRegistration";

// Expo Router's ErrorBoundary: a render error in any screen shows a message
// with a "Try again" button instead of the red crash screen / a blank app.
export { ErrorBoundary } from "expo-router";

// One QueryClient for the app's lifetime — created outside the component so
// Fast Refresh during dev doesn't spin up a new cache (and lose it) on every edit.
const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: (failureCount, error) => {
        if (
          error instanceof ApiError &&
          (error.isUnauthorized || error.isRateLimited)
        )
          return false;
        return failureCount < 2;
      },
    },
  },
});

// Keep the splash screen up until fonts are ready so text never flashes in the
// wrong face. (Errors in preventAutoHide are harmless — e.g. fast refresh.)
SplashScreen.preventAutoHideAsync().catch(() => {});

function SessionRoutes() {
  const { status } = useAuth();
  const path = usePathname();
  const isPublic =
    [
      "/",
      "/welcome",
      "/login",
      "/create-account",
      "/verify-otp",
      "/account-verified",
      "/reset-password",
    ].includes(path) ||
    (__DEV__ && path.startsWith("/dev/"));
  if (!isPublic && status === "loading")
    return (
      <Box flex={1} alignItems="center" justifyContent="center">
        <Spinner size={3} />
      </Box>
    );
  if (!isPublic && status === "anonymous") return <Redirect href="/login" />;
  if (!isPublic && status === "unavailable") return <SessionRecovery />;
  return <Slot />;
}

export default function RootLayout() {
  // The design uses Graphik (licensed, not in the repo). Inter is loaded under
  // Graphik's names because @hatch/ui's text variants already reference
  // 'Graphik-Regular' / 'Graphik-Medium' — swap these two lines if the real
  // font files are ever supplied.
  const [fontsLoaded, fontError] = useFonts({
    "Graphik-Regular": Inter_400Regular,
    "Graphik-Medium": Inter_500Medium,
    "Graphik-Semibold": Inter_600SemiBold,
  });
  const ready = fontsLoaded || !!fontError;

  useEffect(() => {
    if (ready) SplashScreen.hideAsync().catch(() => {});
  }, [ready]);

  if (!ready) return null;

  return (
    <HatchProvider>
      <View
        style={{
          flex: 1,
          width: "100%",
          maxWidth: Platform.OS === "web" ? 393 : undefined,
          alignSelf: "center",
        }}
      >
        <QueryClientProvider client={queryClient}>
          <AuthProvider>
            <ApiProvider>
              <SocketProvider>
                <AuthGate />
                <PushRegistration />
                <SessionRoutes />
              </SocketProvider>
            </ApiProvider>
          </AuthProvider>
        </QueryClientProvider>
      </View>
    </HatchProvider>
  );
}
