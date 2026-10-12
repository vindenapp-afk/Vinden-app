import { useState } from "react";
import { ScrollView, View } from "react-native";
import { router } from "expo-router";
import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { Text } from "@hatch/ui";
import { useApi } from "../../state/ApiProvider";
import { useAuth } from "../../state/AuthProvider";
import { getBlog } from "../../services/content";
import { usePostActions } from "../../services/engagement.hooks";
import { QueryBoundary } from "../../components/QueryBoundary";
import { BottomSheet } from "../../components/BottomSheet";
import { Header, Label, Notice, Pill } from "../communities/communityUi";
import { CircleAvatar, HOME } from "./homeUi";

function Reader({ id }: { id: string }) {
  const api = useApi();
  const qc = useQueryClient();
  const { user } = useAuth();
  const { data: blog } = useSuspenseQuery({
    queryKey: ["blog", id],
    queryFn: () => getBlog(api, id),
  });
  const actions = usePostActions(id);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const own = blog.author?.id === user?.id;
  const error =
    actions.react.error || actions.remove.error || actions.toggleSave.error;
  const author =
    [blog.author?.firstName, blog.author?.lastName].filter(Boolean).join(" ") ||
    blog.author?.username ||
    "Member";
  return (
    <View style={{ flex: 1, backgroundColor: "#ffffff" }}>
      <Header
        title="Article"
        fallback="/(tabs)/home"
        right={
          own ? (
            <Pill
              label="Edit"
              tone="gray"
              onPress={() => router.push(("/blogs/" + id + "/edit") as any)}
            />
          ) : undefined
        }
      />
      <ScrollView
        contentContainerStyle={{
          padding: HOME.side,
          gap: 20,
          paddingBottom: 48,
        }}
      >
        {blog.status === "draft" ? (
          <Notice message="Draft: only you can read this article." />
        ) : null}
        <View style={{ flexDirection: "row", gap: 12, alignItems: "center" }}>
          <CircleAvatar uri={blog.author?.avatarUrl} name={author} size={44} />
          <Label>{author}</Label>
        </View>
        <Text
          accessibilityRole="header"
          style={{
            fontFamily: "Graphik-Medium",
            fontSize: 28,
            lineHeight: 36,
            color: HOME.dark,
          }}
        >
          {blog.title}
        </Text>
        {blog.description ? (
          <Text style={{ fontSize: 16, lineHeight: 25, color: "#60646c" }}>
            {blog.description}
          </Text>
        ) : null}
        {String(blog.contentMd)
          .split(/\n\s*\n/)
          .map((paragraph, i) => (
            <Text
              key={i}
              selectable
              style={{ fontSize: 15, lineHeight: 25, color: HOME.dark }}
            >
              {paragraph}
            </Text>
          ))}
        <View
          style={{
            borderTopWidth: 1,
            borderTopColor: HOME.line,
            paddingTop: 16,
            flexDirection: "row",
            flexWrap: "wrap",
            gap: 12,
          }}
        >
          <Pill
            label={
              (blog.myReaction ? "Unlike" : "Like") +
              " " +
              (blog.counts?.like || 0)
            }
            tone={blog.myReaction ? "blue" : "gray"}
            disabled={actions.react.isPending}
            onPress={() =>
              actions.react.mutate(blog.myReaction ? null : "like", {
                onSuccess: () => {
                  void qc.invalidateQueries({ queryKey: ["blog", id] });
                },
              })
            }
          />
          <Pill
            label="Comments"
            tone="gray"
            onPress={() => router.push(("/posts/" + id + "/comments") as any)}
          />
          <Pill
            label={blog.isSaved ? "Unsave" : "Save article"}
            tone="gray"
            disabled={actions.toggleSave.isPending}
            onPress={() =>
              actions.toggleSave.mutate(undefined, {
                onSuccess: () => {
                  void qc.invalidateQueries({ queryKey: ["blog", id] });
                },
              })
            }
          />
          {own ? (
            <Pill
              label="Delete article"
              tone="red"
              onPress={() => setConfirmDelete(true)}
            />
          ) : null}
        </View>
        <Notice error message={error instanceof Error ? error.message : ""} />
      </ScrollView>
      <BottomSheet
        visible={confirmDelete}
        onClose={() => setConfirmDelete(false)}
      >
        <View style={{ padding: 20, gap: 16 }}>
          <Label size={20}>Delete article?</Label>
          <Text style={{ color: HOME.muted }}>This cannot be undone.</Text>
          <Notice
            error
            message={
              actions.remove.error instanceof Error
                ? actions.remove.error.message
                : ""
            }
          />
          <Pill
            label="Confirm delete"
            tone="red"
            disabled={actions.remove.isPending}
            onPress={() =>
              actions.remove.mutate(undefined, {
                onSuccess: () => {
                  void qc.invalidateQueries({ queryKey: ["profile"] });
                  router.replace("/(tabs)/home");
                },
              })
            }
          />
          <Pill
            label="Cancel"
            tone="gray"
            disabled={actions.remove.isPending}
            onPress={() => setConfirmDelete(false)}
          />
        </View>
      </BottomSheet>
    </View>
  );
}
export default function BlogReaderScreen({ id }: { id: string }) {
  return (
    <QueryBoundary key={id}>
      <Reader id={id} />
    </QueryBoundary>
  );
}
