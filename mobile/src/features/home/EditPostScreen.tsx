import { useState } from "react";
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  TextInput,
  View,
} from "react-native";
import { router } from "expo-router";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Text } from "@hatch/ui";
import { usePost, postKeys } from "../../services/engagement.hooks";
import { updatePost } from "../../services/engagement";
import { useApi } from "../../state/ApiProvider";
import { useAuth } from "../../state/AuthProvider";
import { QueryBoundary } from "../../components/QueryBoundary";
import { Header, Pill, Notice } from "../communities/communityUi";
import { CircleAvatar, HOME } from "./homeUi";

function Editor({ id }: { id: string }) {
  const { data: post } = usePost(id);
  const { user } = useAuth();
  const api = useApi();
  const qc = useQueryClient();
  const [text, setText] = useState(post.text);
  const save = useMutation({
    mutationFn: () => updatePost(api, id, { contentText: text.trim() }),
    onSuccess: async () => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["feed"] }),
        qc.invalidateQueries({ queryKey: postKeys.detail(id) }),
        qc.invalidateQueries({ queryKey: ["profile"] }),
        qc.invalidateQueries({ queryKey: ["communities"] }),
      ]);
      if (router.canGoBack()) router.back();
      else router.replace(("/posts/" + id) as any);
    },
  });
  const own = !!user?.id && post.authorId === user.id;
  const valid = text.trim().length > 0 || post.imageUris.length > 0;
  const changed = text.trim() !== post.text.trim();
  return (
    <View style={{ flex: 1, backgroundColor: "#ffffff" }}>
      <Header
        title="Edit post"
        fallback={"/posts/" + id}
        right={
          <Pill
            label={save.isPending ? "Saving..." : "Save"}
            disabled={!own || !valid || !changed || save.isPending}
            onPress={() => {
              if (!save.isPending && own && valid) save.mutate();
            }}
          />
        }
      />
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={{ flex: 1 }}
      >
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ padding: HOME.side, gap: 16 }}
        >
          <View style={{ flexDirection: "row", gap: 12, alignItems: "center" }}>
            <CircleAvatar uri={post.avatarUrl} name={post.name} size={44} />
            <Text
              style={{
                fontFamily: "Graphik-Medium",
                fontSize: 16,
                color: HOME.dark,
              }}
            >
              {post.name}
            </Text>
          </View>
          {!own ? (
            <Notice error message="Only the author can edit this post." />
          ) : (
            <>
              <TextInput
                accessibilityLabel="Edit post text"
                multiline
                value={text}
                onChangeText={setText}
                maxLength={10000}
                editable={!save.isPending}
                placeholder="What would you like to change?"
                textAlignVertical="top"
                style={{
                  minHeight: 200,
                  color: HOME.dark,
                  fontFamily: "Graphik-Regular",
                  fontSize: 15,
                  lineHeight: 23,
                  padding: 12,
                  borderWidth: 1,
                  borderColor: HOME.line,
                  borderRadius: 12,
                }}
              />
              <Text
                style={{ fontSize: 12, color: HOME.muted, textAlign: "right" }}
              >
                {text.length.toLocaleString()} / 10,000
              </Text>
              {!valid ? (
                <Notice message="Add some text before saving." error />
              ) : null}
              <Notice
                message={save.error instanceof Error ? save.error.message : ""}
                error
              />
              <Pill
                label="Cancel"
                tone="gray"
                disabled={save.isPending}
                onPress={() =>
                  router.canGoBack()
                    ? router.back()
                    : router.replace(("/posts/" + id) as any)
                }
              />
            </>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}
export default function EditPostScreen({ id }: { id: string }) {
  return (
    <QueryBoundary key={id}>
      <Editor id={id} />
    </QueryBoundary>
  );
}
