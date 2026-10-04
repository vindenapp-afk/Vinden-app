import { Box, Text, Button } from "@hatch/ui";
import { useAuth } from "../state/AuthProvider";

export function SessionRecovery() {
  const { sessionError, refresh, signOut } = useAuth();
  return (
    <Box
      flex={1}
      padding={5}
      gap={4}
      alignItems="center"
      justifyContent="center"
      backgroundColor="bg"
    >
      <Text variant="title">Could not connect</Text>
      <Text variant="body" color="textMuted">
        {sessionError ||
          "Your saved session is kept. Check your connection and try again."}
      </Text>
      <Button
        onPress={() => {
          void refresh().catch(() => {});
        }}
      >
        Try again
      </Button>
      <Button variant="soft" onPress={signOut}>
        Sign out
      </Button>
    </Box>
  );
}
