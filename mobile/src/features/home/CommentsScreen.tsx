import { type ComponentRef, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { router } from "expo-router";
import { Header } from "../communities/communityUi";
import { CircleAvatar } from "./homeUi";
import { BottomSheet } from "../../components/BottomSheet";
import { ActionIcon } from "../../components/ActionIcon";
import { QueryBoundary } from "../../components/QueryBoundary";
import { useAuth } from "../../state/AuthProvider";
import { timeAgo } from "../../services/feed";
import { usePostThread, usePostActions } from "../../services/engagement.hooks";
import { SettingsAction, SettingsHint } from "../settings/settingsUi";
const C = {
  dark: "#202428",
  muted: "#818592",
  line: "#e2e4eb",
  blue: "#3558d5",
};
function Body({ postId }: { postId: string }) {
  const { user } = useAuth(),
    { post, comments } = usePostThread(postId);
  const actions = usePostActions(postId),
    insets = useSafeAreaInsets();
  const [draft, setDraft] = useState(""),
    [reply, setReply] = useState<any>(null),
    [deleting, setDeleting] = useState<any>(null);
  const input = useRef<ComponentRef<typeof TextInput>>(null),
    sendLock = useRef(false);
  const send = async () => {
    const text = draft.trim();
    if (!text || text.length > 1000 || sendLock.current) return;
    sendLock.current = true;
    try {
      await actions.addComment.mutateAsync({
        text,
        ...(reply ? { parentCommentId: reply.id } : {}),
      });
      setDraft((current) => (current.trim() === text ? "" : current));
      setReply(null);
    } catch {
    } finally {
      sendLock.current = false;
    }
  };
  const error =
    actions.addComment.error ||
    actions.commentLike.error ||
    actions.commentDelete.error;
  return (
    <View style={{ flex: 1, backgroundColor: "white" }}>
      <FlatList
        data={comments.data.comments}
        keyExtractor={(c) => c.id}
        contentContainerStyle={{ padding: 16, paddingBottom: 24 }}
        refreshing={comments.isRefetching && !comments.isFetchingNextPage}
        onRefresh={() => comments.refetch()}
        ListHeaderComponent={
          <View
            style={{
              paddingBottom: 20,
              borderBottomWidth: 1,
              borderColor: C.line,
              marginBottom: 12,
            }}
          >
            <Text style={{ fontSize: 12, color: C.muted }}>Replying to</Text>
            <Text
              style={{
                color: C.dark,
                fontFamily: "Graphik-Medium",
                fontSize: 16,
                marginTop: 4,
              }}
            >
              {post.name}
            </Text>
            {post.text ? (
              <Text
                numberOfLines={2}
                style={{
                  fontSize: 14,
                  lineHeight: 21,
                  color: C.muted,
                  marginTop: 8,
                }}
              >
                {post.text}
              </Text>
            ) : null}
          </View>
        }
        ListEmptyComponent={
          <View style={{ paddingVertical: 48, alignItems: "center", gap: 10 }}>
            <ActionIcon name="send" color="#aab8e5" size={32} />
            <Text
              style={{
                color: C.dark,
                fontFamily: "Graphik-Medium",
                fontSize: 16,
              }}
            >
              Start the conversation
            </Text>
            <Text style={{ color: C.muted, fontSize: 14 }}>
              No comments yet. Be the first.
            </Text>
          </View>
        }
        ListFooterComponent={
          comments.isFetchingNextPage ? (
            <ActivityIndicator color={C.blue} />
          ) : comments.hasNextPage ? (
            <SettingsAction
              label={
                comments.isFetchNextPageError
                  ? "Retry loading comments"
                  : "Load more comments"
              }
              onPress={() => comments.fetchNextPage()}
            />
          ) : undefined
        }
        renderItem={({ item: c }) => (
          <View
            style={{
              flexDirection: "row",
              gap: 10,
              paddingVertical: 14,
              marginLeft: c.depth ? Math.min(c.depth, 2) * 18 : 0,
              borderLeftWidth: c.depth ? 1 : 0,
              borderColor: C.line,
              paddingLeft: c.depth ? 10 : 0,
            }}
          >
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={"Open profile " + c.name}
              disabled={!c.username}
              onPress={() =>
                router.push(
                  ("/profile/" + encodeURIComponent(c.username!)) as any,
                )
              }
            >
              <CircleAvatar uri={c.avatarUrl} name={c.name} size={36} />
            </Pressable>
            <View style={{ flex: 1, minWidth: 0 }}>
              <View
                style={{ flexDirection: "row", alignItems: "center", gap: 6 }}
              >
                <Text
                  numberOfLines={2}
                  style={{
                    flex: 1,
                    fontSize: 15,
                    color: C.dark,
                    fontFamily: "Graphik-Medium",
                  }}
                >
                  {c.name}
                </Text>
                {c.authorId === post.authorId ? (
                  <Text
                    style={{
                      fontSize: 11,
                      color: C.blue,
                      paddingHorizontal: 7,
                      paddingVertical: 4,
                      borderRadius: 8,
                      backgroundColor: "#edf2ff",
                    }}
                  >
                    Author
                  </Text>
                ) : null}
                {!c.isDeleted && c.authorId === user?.id ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={"Delete comment by " + c.name}
                    disabled={actions.commentDelete.isPending}
                    onPress={() => setDeleting(c)}
                    style={{
                      width: 44,
                      height: 44,
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <ActionIcon name="delete" size={18} color={C.muted} />
                  </Pressable>
                ) : null}
              </View>
              <Text
                style={{
                  fontSize: 15,
                  lineHeight: 23,
                  color: c.isDeleted ? C.muted : C.dark,
                }}
              >
                {c.text}
              </Text>
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 8,
                  marginTop: 4,
                }}
              >
                <Text style={{ fontSize: 12, color: C.muted }}>
                  {timeAgo(c.createdAt)}
                </Text>
                {!c.isDeleted ? (
                  <>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={"Reply to " + c.name}
                      disabled={actions.addComment.isPending}
                      onPress={() => {
                        setReply(c);
                        input.current?.focus();
                      }}
                      style={{
                        minHeight: 44,
                        paddingHorizontal: 8,
                        justifyContent: "center",
                      }}
                    >
                      <Text
                        style={{
                          fontSize: 13,
                          fontFamily: "Graphik-Medium",
                          color: C.muted,
                        }}
                      >
                        Reply
                      </Text>
                    </Pressable>
                    <View style={{ flex: 1 }} />
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={
                        (c.likedByViewer ? "Unlike" : "Like") +
                        " comment by " +
                        c.name
                      }
                      aria-pressed={c.likedByViewer}
                      disabled={actions.commentLike.isPending}
                      onPress={() =>
                        actions.commentLike.mutate({
                          commentId: c.id,
                          liked: c.likedByViewer,
                        })
                      }
                      style={{
                        minHeight: 44,
                        minWidth: 44,
                        flexDirection: "row",
                        gap: 6,
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      <ActionIcon
                        name="heart"
                        size={21}
                        color={c.likedByViewer ? "#ed2939" : C.dark}
                        filled={c.likedByViewer}
                      />
                      <Text style={{ color: C.dark, fontSize: 13 }}>
                        {c.likes}
                      </Text>
                    </Pressable>
                  </>
                ) : null}
              </View>
            </View>
          </View>
        )}
      />
      <View
        style={{
          paddingHorizontal: 16,
          paddingTop: 10,
          paddingBottom: Math.max(insets.bottom, 12),
          borderTopWidth: 1,
          borderColor: C.line,
          gap: 8,
        }}
      >
        {reply ? (
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
            }}
          >
            <Text
              numberOfLines={1}
              style={{ color: C.blue, flex: 1, fontSize: 13 }}
            >
              Replying to {reply.name}
            </Text>
            <SettingsAction
              label="Cancel reply"
              disabled={actions.addComment.isPending}
              onPress={() => setReply(null)}
            />
          </View>
        ) : null}
        {error ? (
          <SettingsHint error>
            {error instanceof Error
              ? error.message
              : "Could not update comments. Try again."}
          </SettingsHint>
        ) : null}
        <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
          <TextInput
            ref={input}
            accessibilityLabel="Comment"
            placeholder={reply ? "Write a reply..." : "Write a comment..."}
            placeholderTextColor={C.muted}
            multiline
            maxLength={1000}
            value={draft}
            editable={!actions.addComment.isPending}
            onChangeText={setDraft}
            style={{
              flex: 1,
              minHeight: 44,
              maxHeight: 120,
              borderRadius: 6,
              borderWidth: 1,
              borderColor: C.line,
              paddingHorizontal: 16,
              paddingVertical: 12,
              fontSize: 14,
              color: C.dark,
              backgroundColor: "#fafbfe",
            }}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Send comment"
            disabled={!draft.trim() || actions.addComment.isPending}
            aria-disabled={!draft.trim() || actions.addComment.isPending}
            onPress={send}
            style={{
              width: 44,
              height: 44,
              borderRadius: 22,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: !draft.trim() ? "#f0f1f5" : "#edf2ff",
            }}
          >
            {actions.addComment.isPending ? (
              <ActivityIndicator color={C.blue} />
            ) : (
              <ActionIcon
                name="send"
                color={!draft.trim() ? "#adb1bc" : C.blue}
                size={23}
              />
            )}
          </Pressable>
        </View>
        {draft.length >= 900 ? (
          <Text style={{ color: C.muted, fontSize: 12, textAlign: "right" }}>
            {draft.length} / 1,000
          </Text>
        ) : null}
      </View>
      <BottomSheet
        visible={!!deleting}
        onClose={() => {
          if (!actions.commentDelete.isPending) setDeleting(null);
        }}
      >
        <View style={{ padding: 20, gap: 16 }}>
          <Text
            style={{
              color: C.dark,
              fontSize: 18,
              fontFamily: "Graphik-Medium",
            }}
          >
            Delete comment?
          </Text>
          <SettingsHint>This cannot be undone.</SettingsHint>
          <SettingsAction
            label="Confirm delete comment"
            danger
            disabled={actions.commentDelete.isPending}
            onPress={() => {
              if (deleting && !actions.commentDelete.isPending)
                actions.commentDelete.mutate(deleting.id, {
                  onSuccess: () => {
                    if (reply?.id === deleting.id) setReply(null);
                    setDeleting(null);
                  },
                });
            }}
          />
          <SettingsAction
            label="Cancel"
            disabled={actions.commentDelete.isPending}
            onPress={() => setDeleting(null)}
          />
          {actions.commentDelete.error ? (
            <SettingsHint error>
              {actions.commentDelete.error.message}
            </SettingsHint>
          ) : null}
        </View>
      </BottomSheet>
    </View>
  );
}
export default function CommentsScreen({ id }: { id: string }) {
  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: "white" }}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <Header title="Comments" fallback={"/posts/" + id} />
      <QueryBoundary
        key={id}
        pending={
          <View
            style={{
              flex: 1,
              justifyContent: "center",
              alignItems: "center",
              backgroundColor: "white",
            }}
          >
            <ActivityIndicator color={C.blue} />
          </View>
        }
        fallback={(error, reset) => (
          <View
            style={{ flex: 1, padding: 24, gap: 16, backgroundColor: "white" }}
          >
            <SettingsHint error>
              {error instanceof Error
                ? error.message
                : "Could not load comments."}
            </SettingsHint>
            <SettingsAction label="Try again" onPress={reset} />
          </View>
        )}
      >
        <Body postId={id} />
      </QueryBoundary>
    </KeyboardAvoidingView>
  );
}
