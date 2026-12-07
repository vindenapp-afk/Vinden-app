import { Redirect } from "expo-router";
import { Box, Spinner } from "../src/ui";
import { useAuth } from "../src/state/AuthProvider";
import { SessionRecovery } from "../src/components/SessionRecovery";

/**
 * Root gate: mirrors the branching in apps/web/src/App.jsx (`status`/`route`
 * from useAuth) — but expressed as Expo Router redirects instead of
 * conditional rendering, since that's the idiomatic way to gate a stack here.
 */
export default function Index() {
  const { status, route } = useAuth();

  if (status === "loading") {
    return (
      <Box
        flex={1}
        alignItems="center"
        justifyContent="center"
        backgroundColor="bg"
      >
        <Spinner size={3} />
      </Box>
    );
  }

  if (status === "anonymous") return <Redirect href="/welcome" />;
  if (status === "unavailable") return <SessionRecovery />;
  if (route === "onboarding") return <Redirect href="/onboarding" />;
  return <Redirect href="/(tabs)/work" />;
}
