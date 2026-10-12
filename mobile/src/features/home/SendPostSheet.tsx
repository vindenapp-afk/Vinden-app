import { useState } from "react";
import { ActivityIndicator, ScrollView, TextInput, View } from "react-native";
import { router } from "expo-router";
import { createURL } from "expo-linking";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { BottomSheet } from "../../components/BottomSheet";
import { QueryBoundary } from "../../components/QueryBoundary";
import { useConversations, messageKeys } from "../../services/messages.hooks";
import { sendMessage } from "../../services/messages";
import { useSocketEvent } from "../../realtime/SocketProvider";
import { useApi } from "../../state/ApiProvider";
import { Label, Pill, Notice } from "../communities/communityUi";
import { CircleAvatar, HOME } from "./homeUi";

function Recipients({
  postId,
  onSent,
  onClose,
}: {
  postId: string;
  onSent: () => void;
  onClose: () => void;
}) {
  const { data } = useConversations(useSocketEvent);
  const api = useApi();
  const qc = useQueryClient();
  const [search, setSearch] = useState("");
  const send = useMutation({
    mutationFn: (conversationId: string) =>
      sendMessage(
        api,
        conversationId,
        "Check out this post: " + createURL("/posts/" + postId),
      ),
    onSuccess: async (_result, conversationId) => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: messageKeys.conversations() }),
        qc.invalidateQueries({ queryKey: messageKeys.thread(conversationId) }),
      ]);
      onSent();
    },
  });
  const rows = data.conversations.filter((row: { name: string }) =>
    row.name.toLowerCase().includes(search.trim().toLowerCase()),
  );
  return (
    <View style={{ gap: 16 }}>
      <TextInput
        accessibilityLabel="Search conversations"
        value={search}
        onChangeText={setSearch}
        placeholder="Search conversations"
        style={{
          minHeight: 44,
          borderWidth: 1,
          borderColor: HOME.line,
          borderRadius: 22,
          paddingHorizontal: 16,
          color: HOME.dark,
          fontFamily: "Graphik-Regular",
          fontSize: 14,
        }}
      />
      <Notice
        message={send.error instanceof Error ? send.error.message : ""}
        error
      />
      <ScrollView
        style={{ maxHeight: 300 }}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ gap: 16 }}
      >
        {rows.length === 0 ? (
          <>
            <Notice
              message={
                search.trim()
                  ? "No conversations match your search."
                  : "Start a conversation from a profile, then share a post here."
              }
            />
            <Pill
              label="Open messages"
              tone="gray"
              onPress={() => {
                onClose();
                router.push("/messages");
              }}
            />
          </>
        ) : (
          rows.map(
            (row: { id: string; name: string; avatarUrl: string | null }) => (
              <View
                key={row.id}
                style={{ flexDirection: "row", alignItems: "center", gap: 12 }}
              >
                <CircleAvatar uri={row.avatarUrl} name={row.name} size={40} />
                <View style={{ flex: 1 }}>
                  <Label numberOfLines={1}>{row.name}</Label>
                </View>
                {send.isPending && send.variables === row.id ? (
                  <ActivityIndicator color={HOME.blue} />
                ) : (
                  <Pill
                    label="Send"
                    accessibilityLabel={"Send to " + row.name}
                    disabled={send.isPending}
                    onPress={() => {
                      if (!send.isPending) send.mutate(row.id);
                    }}
                  />
                )}
              </View>
            ),
          )
        )}
      </ScrollView>
    </View>
  );
}
export function SendPostSheet({
  postId,
  onClose,
  onSent,
}: {
  postId: string | null;
  onClose: () => void;
  onSent: () => void;
}) {
  return (
    <BottomSheet visible={!!postId} onClose={onClose}>
      <View style={{ padding: 20, gap: 16 }}>
        <Label size={20}>Send post</Label>
        {postId ? (
          <QueryBoundary key={postId}>
            <Recipients postId={postId} onSent={onSent} onClose={onClose} />
          </QueryBoundary>
        ) : null}
        <Pill label="Cancel" tone="gray" onPress={onClose} />
      </View>
    </BottomSheet>
  );
}
