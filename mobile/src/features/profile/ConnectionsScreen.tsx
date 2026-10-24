import { ScrollView } from "react-native";
import { Header, Notice } from "./profileUi";
import { useState } from "react";
import { Pressable } from "react-native";
import { router } from "expo-router";
import { Box, Text, IconButton, Button, Avatar } from "@hatch/ui";
import { QueryBoundary } from "../../components/QueryBoundary";
import {
  useConnections,
  useConnectionActions,
} from "../../services/connections.hooks";
import { connectionName } from "../../services/connections";

function Row({ c, children }: { c: any; children: React.ReactNode }) {
  const u = c.user;
  return (
    <Box
      flexDirection="row"
      alignItems="center"
      justifyContent="space-between"
      paddingVertical={3}
      gap={3}
      borderBottomWidth={1}
      style={{ borderColor: "rgba(0,0,0,0.06)" }}
    >
      <Pressable
        onPress={() => u?.username && router.push(`/profile/${u.username}`)}
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 12,
          flex: 1,
          minWidth: 0,
        }}
      >
        <Avatar
          uri={u?.avatarUrl ?? undefined}
          name={connectionName(u)}
          size="md"
        />
        <Box flex={1}>
          <Text variant="bodyStrong" numberOfLines={1}>
            {connectionName(u)}
          </Text>
          {u?.headline ? (
            <Text variant="caption" color="textMuted" numberOfLines={1}>
              {u.headline}
            </Text>
          ) : null}
        </Box>
      </Pressable>
      <Box flexDirection="row" gap={2}>
        {children}
      </Box>
    </Box>
  );
}

function LoadMore({ query }: { query: any }) {
  if (!query.hasNextPage) return null;
  return (
    <Box alignItems="center" paddingVertical={3}>
      <Button
        size={1}
        variant="soft"
        color="neutral"
        disabled={query.isFetchingNextPage}
        onPress={() => query.fetchNextPage()}
      >
        {query.isFetchingNextPage ? "Loading…" : "Load more"}
      </Button>
    </Box>
  );
}

function PendingList() {
  const query = useConnections("pending");
  const { data } = query;
  const actions = useConnectionActions();
  const busy = actions.respond.isPending;

  if (data.connections.length === 0) {
    return (
      <Box alignItems="center" paddingVertical={9}>
        <Text variant="body" color="textMuted">
          No pending requests.
        </Text>
      </Box>
    );
  }
  return (
    <Box>
      <Notice
        message={
          (actions.respond.error as any)?.message ||
          (actions.remove.error as any)?.message ||
          ""
        }
        error
      />
      {data.connections.map((c: any) => (
        <Row key={c.id} c={c}>
          {c.direction === "incoming" ? (
            <>
              <Button
                size={1}
                disabled={busy}
                onPress={() =>
                  actions.respond.mutate({ id: c.id, action: "accept" })
                }
              >
                Accept
              </Button>
              <Button
                size={1}
                variant="soft"
                color="neutral"
                disabled={busy}
                onPress={() =>
                  actions.respond.mutate({ id: c.id, action: "decline" })
                }
              >
                Decline
              </Button>
            </>
          ) : (
            <Button
              size={1}
              variant="soft"
              color="neutral"
              disabled={busy}
              onPress={() =>
                actions.respond.mutate({ id: c.id, action: "withdraw" })
              }
            >
              Withdraw
            </Button>
          )}
        </Row>
      ))}
      <LoadMore query={query} />
    </Box>
  );
}

function AcceptedList() {
  const query = useConnections("accepted");
  const { data } = query;
  const actions = useConnectionActions();

  if (data.connections.length === 0) {
    return (
      <Box alignItems="center" paddingVertical={9}>
        <Text variant="body" color="textMuted">
          No connections yet.
        </Text>
      </Box>
    );
  }
  return (
    <Box>
      <Notice message={(actions.remove.error as any)?.message || ""} error />
      {data.connections.map((c: any) => (
        <Row key={c.id} c={c}>
          <Button
            size={1}
            variant="ghost"
            color="error"
            disabled={actions.remove.isPending}
            onPress={() => actions.remove.mutate(c.id)}
          >
            Remove
          </Button>
        </Row>
      ))}
      <LoadMore query={query} />
    </Box>
  );
}

// Port of frontend/src/features/profile/ConnectionsScreen.jsx — the web
// version's "Message" button on accepted connections is dropped for now
// (messaging is M7 scope).
export default function ConnectionsScreen() {
  const [tab, setTab] = useState<"Requests" | "Connections">("Requests");

  return (
    <Box flex={1} backgroundColor="bg">
      <Header title="Connections" fallback="/profile" />

      <Box
        flexDirection="row"
        gap={5}
        paddingHorizontal={4}
        borderBottomWidth={1}
        style={{ borderColor: "rgba(0,0,0,0.08)" }}
      >
        {(["Requests", "Connections"] as const).map((t) => (
          <Pressable key={t} onPress={() => setTab(t)}>
            <Box
              paddingBottom={2}
              borderBottomWidth={2}
              style={{ borderColor: tab === t ? "#2977ff" : "transparent" }}
            >
              <Text
                variant="bodyStrong"
                color={tab === t ? "accentText" : "textMuted"}
              >
                {t}
              </Text>
            </Box>
          </Pressable>
        ))}
      </Box>

      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 32 }}>
        <QueryBoundary key={tab}>
          {tab === "Requests" ? <PendingList /> : <AcceptedList />}
        </QueryBoundary>
      </ScrollView>
    </Box>
  );
}
