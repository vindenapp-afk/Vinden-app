import { useState } from "react";
import { Platform, ScrollView, Share, View } from "react-native";
import { router } from "expo-router";
import { createURL } from "expo-linking";
import * as Clipboard from "expo-clipboard";
import { QueryBoundary } from "../../components/QueryBoundary";
import { BottomSheet } from "../../components/BottomSheet";
import { useAuth } from "../../state/AuthProvider";
import { usePost, usePostActions } from "../../services/engagement.hooks";
import { REPORT_REASONS } from "../../services/engagement";
import { FeedPostCard } from "./FeedPostCard";
import { Header, Label, Pill, Notice } from "../communities/communityUi";
function PostDetail({ id }: { id: string }) {
  const { user } = useAuth(),
    { data: post } = usePost(id),
    actions = usePostActions(id);
  const [sheet, setSheet] = useState<"options" | "report" | "delete" | null>(
      null,
    ),
    [notice, setNotice] = useState("");
  const own = post.authorId === user?.id;
  const error =
    actions.toggleSave.error ||
    actions.report.error ||
    actions.remove.error ||
    actions.mute.error;
  const share = async () => {
    try {
      const link = createURL("/posts/" + id);
      if (Platform.OS === "web") {
        await Clipboard.setStringAsync(link);
        setNotice("Post link copied.");
      } else await Share.share({ message: link });
    } catch (e: any) {
      setNotice(e.message);
    }
  };
  return (
    <View style={{ flex: 1, backgroundColor: "white" }}>
      <Header title="Post" fallback="/(tabs)/work" />
      <ScrollView contentContainerStyle={{ paddingBottom: 24 }}>
        <FeedPostCard
          card={post}
          saveBusy={actions.toggleSave.isPending}
          onComment={() => router.push(`/posts/${id}/comments`)}
          onSave={() => actions.toggleSave.mutate()}
          onMore={() => setSheet("options")}
        />
        <View style={{ paddingHorizontal: 16 }}>
          <Notice message={notice} />
          <Notice message={(error as any)?.message || ""} error />
        </View>
      </ScrollView>
      <BottomSheet visible={!!sheet} onClose={() => setSheet(null)}>
        <ScrollView contentContainerStyle={{ padding: 20, gap: 16 }}>
          <Label size={20}>
            {sheet === "report"
              ? "Report post"
              : sheet === "delete"
                ? "Delete post?"
                : "Post options"}
          </Label>
          {sheet === "options" ? (
            <>
              <Pill
                label={post.isSaved ? "Unsave" : "Save"}
                tone="gray"
                disabled={actions.toggleSave.isPending}
                onPress={() =>
                  actions.toggleSave.mutate(undefined, {
                    onSuccess: () => setSheet(null),
                  })
                }
              />
              <Pill
                label="Share"
                tone="gray"
                onPress={() => {
                  setSheet(null);
                  share();
                }}
              />
              {own ? (
                <>
                  {post.postType === "work" ? (
                    <Pill
                      label="Edit work"
                      tone="gray"
                      onPress={() => {
                        setSheet(null);
                        router.push(("/work/" + id + "/edit") as any);
                      }}
                    />
                  ) : null}
                  <Pill
                    label="Delete post"
                    tone="red"
                    onPress={() => setSheet("delete")}
                  />
                </>
              ) : (
                <>
                  <Pill
                    label="Mute author"
                    tone="gray"
                    disabled={actions.mute.isPending}
                    onPress={() =>
                      actions.mute.mutate(undefined, {
                        onSuccess: () => {
                          setSheet(null);
                          router.replace("/(tabs)/work");
                        },
                      })
                    }
                  />
                  <Pill
                    label="Report"
                    tone="gray"
                    onPress={() => setSheet("report")}
                  />
                </>
              )}
            </>
          ) : sheet === "report" ? (
            REPORT_REASONS.map((reason) => (
              <Pill
                key={reason}
                label={reason}
                tone="gray"
                disabled={actions.report.isPending}
                onPress={() =>
                  actions.report.mutate(reason, {
                    onSuccess: () => {
                      setSheet(null);
                      setNotice("Post reported.");
                    },
                  })
                }
              />
            ))
          ) : (
            <>
              <Notice message="This can’t be undone." />
              <Pill
                label="Confirm delete"
                tone="red"
                disabled={actions.remove.isPending}
                onPress={() =>
                  actions.remove.mutate(undefined, {
                    onSuccess: () => router.replace("/(tabs)/work"),
                  })
                }
              />
            </>
          )}
          <Notice message={(error as any)?.message || ""} error />
          <Pill label="Cancel" tone="gray" onPress={() => setSheet(null)} />
        </ScrollView>
      </BottomSheet>
    </View>
  );
}
export default function PostDetailScreen({ id }: { id: string }) {
  return (
    <QueryBoundary key={id}>
      <PostDetail id={id} />
    </QueryBoundary>
  );
}
