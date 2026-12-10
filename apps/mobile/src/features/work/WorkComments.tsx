import { useState } from "react";
import { View } from "react-native";
import { useQueryClient } from "@tanstack/react-query";
import { useComments, usePostActions } from "../../services/engagement.hooks";
import { CircleAvatar } from "../home/homeUi";
import { timeAgo } from "../../services/feed";
import { useAuth } from "../../state/AuthProvider";
import { C, Label, Copy, Pill, Field, Notice } from "./workUi";
export default function WorkComments({ id }: { id: string }) {
  const { user } = useAuth(),
    q = useComments(id),
    actions = usePostActions(id),
    qc = useQueryClient();
  const [draft, setDraft] = useState(""),
    [error, setError] = useState(""),
    [reply, setReply] = useState<{ id: string; name: string } | null>(null);
  async function send() {
    if (!draft.trim()) return;
    setError("");
    try {
      await actions.addComment.mutateAsync({
        text: draft.trim(),
        parentCommentId: reply?.id,
      });
      setDraft("");
      setReply(null);
      qc.invalidateQueries({ queryKey: ["works"] });
    } catch (e: any) {
      setError(e.message || "Could not post your comment. Your text is kept.");
    }
  }
  return (
    <View style={{ gap: 16 }}>
      <Label>Comments</Label>
      {q.data.comments.length ? (
        q.data.comments.map((c: any) => (
          <View
            key={c.id}
            style={{
              flexDirection: "row",
              gap: 10,
              marginLeft: Math.min(c.depth || 0, 2) * 16,
            }}
          >
            <CircleAvatar name={c.name} uri={c.avatarUrl} size={36} />
            <View style={{ flex: 1, gap: 6 }}>
              <Label>{c.name}</Label>
              <Copy muted>{timeAgo(c.createdAt)}</Copy>
              <Copy>{c.text}</Copy>
              {!c.isDeleted ? (
                <View
                  style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}
                >
                  <Pill
                    label="Reply"
                    tone="gray"
                    onPress={() => setReply({ id: c.id, name: c.name })}
                  />
                  <Pill
                    label={(c.likedByViewer ? "♥ " : "♡ ") + c.likes}
                    tone="gray"
                    disabled={actions.commentLike.isPending}
                    onPress={() =>
                      actions.commentLike.mutate(
                        { commentId: c.id, liked: c.likedByViewer },
                        { onError: (e: any) => setError(e.message) },
                      )
                    }
                  />
                  {c.authorId === user?.id ? (
                    <Pill
                      label="Delete"
                      tone="gray"
                      disabled={actions.commentDelete.isPending}
                      onPress={() =>
                        actions.commentDelete.mutate(c.id, {
                          onSuccess: () =>
                            qc.invalidateQueries({ queryKey: ["works"] }),
                          onError: (e: any) => setError(e.message),
                        })
                      }
                    />
                  ) : null}
                </View>
              ) : null}
            </View>
          </View>
        ))
      ) : (
        <Copy muted>Start the conversation. Share thoughtful feedback.</Copy>
      )}
      {q.hasNextPage ? (
        <Pill
          label="More comments"
          tone="soft"
          disabled={q.isFetchingNextPage}
          onPress={() => q.fetchNextPage()}
        />
      ) : null}
      <Notice message={error} error />
      {reply ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Copy muted>Replying to {reply.name}</Copy>
          <Pill
            label="Cancel reply"
            tone="gray"
            onPress={() => setReply(null)}
          />
        </View>
      ) : null}
      <View
        style={{
          flexDirection: "row",
          gap: 8,
          alignItems: "center",
          paddingTop: 12,
          borderTopWidth: 1,
          borderTopColor: C.line,
        }}
      >
        <CircleAvatar
          name={user?.firstName || "You"}
          uri={user?.avatarUrl}
          size={32}
        />
        <View style={{ flex: 1 }}>
          <Field
            accessibilityLabel="Work comment"
            placeholder="Add a comment…"
            value={draft}
            maxLength={5000}
            onChangeText={setDraft}
            editable={!actions.addComment.isPending}
          />
        </View>
        <Pill
          label={actions.addComment.isPending ? "Posting…" : "Post"}
          disabled={actions.addComment.isPending || !draft.trim()}
          onPress={send}
        />
      </View>
    </View>
  );
}
