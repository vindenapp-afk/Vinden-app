import { Platform } from "react-native";
import { createURL } from "expo-linking";
import { BottomSheet } from "../../components/BottomSheet";
import { Label, Pill, Notice } from "../communities/communityUi";
import { useMemo, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useApi } from "../../state/ApiProvider";
import { listConnections, removeConnection } from "../../services/connections";
import { SendPostSheet } from "./SendPostSheet";
import {
  ActivityIndicator,
  FlatList,
  RefreshControl,
  Share,
  View,
} from "react-native";
import { router } from "expo-router";
import * as Clipboard from "expo-clipboard";
import { Text } from "@hatch/ui";
import { QueryBoundary } from "../../components/QueryBoundary";
import { useAuth } from "../../state/AuthProvider";
import {
  useHomeFeed,
  useReactMutation,
  useDeletePostMutation,
  useToggleSaveMutation,
  useToggleRepostMutation,
  useSharePostMutation,
  useReportPostMutation,
  useMuteAuthorMutation,
} from "../../services/feed.hooks";
import { useConnectionActions } from "../../services/connections.hooks";
import type { FeedCard } from "../../services/feed";
import { useTotalUnreadMessages } from "../../services/messages.hooks";
import { useNotificationCount } from "../../services/notifications.hooks";
import { useSocketEvent } from "../../realtime/SocketProvider";
import { FeedPostCard } from "./FeedPostCard";
import { FeedFilterSheet, FILTER_POST_TYPES } from "./FeedFilterSheet";
import { AddNewSheet, type AddNewChoice } from "./AddNewSheet";
import { PostOptionsSheet, type PostOption } from "./PostOptionsSheet";
import { HomeHeader, FilterBar } from "./HomeChrome";
import { HOME } from "./homeUi";
import {
  FeedButton,
  FeedEmptyState,
  FeedSkeleton,
  FeedUnavailable,
} from "./HomeFeedStates";

const REPORT_REASONS = [
  "Spam",
  "Harassment",
  "False information",
  "Inappropriate content",
  "Something else",
];
const SOON: Record<string, string> = {
  blog: "Writing a blog",
  podcast: "Adding a podcast",
  event: "Hosting an event",
  product: "Launching a product",
};

/**
 * Figma: Home/Pefect Home + the sheets in Home/{Filter Feeds, + Add New,
 * Post Options, Reaction, Connection}. Header (avatar + "Hi, name", search /
 * bell / chat), filter bar ("All ⌄" tab + "Add New" pill), then the feed.
 */
function FeedList({
  userId,
  filter,
  onClearFilter,
}: {
  userId?: string;
  filter: string | null;
  onClearFilter: () => void;
}) {
  const {
    data,
    hasNextPage,
    fetchNextPage,
    isFetchingNextPage,
    isFetchNextPageError,
    isRefetchError,
    refetch,
    isRefetching,
  } = useHomeFeed();
  const reactMutation = useReactMutation();
  const deleteMutation = useDeletePostMutation();
  const saveMutation = useToggleSaveMutation();
  const repostMutation = useToggleRepostMutation();
  const shareMutation = useSharePostMutation();
  const reportMutation = useReportPostMutation();
  const muteMutation = useMuteAuthorMutation();
  const { connect } = useConnectionActions();
  const api = useApi();
  const qc = useQueryClient();
  const disconnect = useMutation({
    mutationFn: async (authorId: string) => {
      let cursor: string | undefined;
      do {
        const page = await listConnections(api, { state: "accepted", cursor });
        const connection = page.connections?.find(
          (row: { user?: { id: string } }) => row.user?.id === authorId,
        );
        if (connection) return removeConnection(api, connection.id);
        cursor = page.nextCursor || undefined;
      } while (cursor);
      throw new Error(
        "This connection is no longer available. Refresh your feed.",
      );
    },
    onSuccess: async () => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["connections"] }),
        qc.invalidateQueries({ queryKey: ["feed"] }),
        qc.invalidateQueries({ queryKey: ["profile"] }),
      ]);
      setDialog(null);
      setNotice("Connection removed.");
    },
  });
  const [sendPostId, setSendPostId] = useState<string | null>(null);
  const [optionsFor, setOptionsFor] = useState<FeedCard | null>(null);
  const [dialog, setDialog] = useState<{
    type: "info" | "report" | "delete" | "disconnect";
    title: string;
    postId?: string;
    authorId?: string;
  } | null>(null);
  const [notice, setNotice] = useState("");
  const [hidden, setHidden] = useState<Set<string>>(new Set());

  const actionError =
    connect.error ||
    reactMutation.error ||
    deleteMutation.error ||
    saveMutation.error ||
    repostMutation.error ||
    shareMutation.error ||
    reportMutation.error ||
    muteMutation.error ||
    disconnect.error;
  const actionErrorMessage =
    actionError instanceof Error
      ? actionError.message
      : "Could not complete the action. Please try again.";
  const allowed = filter ? FILTER_POST_TYPES[filter] : null;
  const cards = useMemo(
    () =>
      data.cards.filter(
        (c: FeedCard) =>
          !hidden.has(c.id) && (!allowed || allowed.includes(c.postType)),
      ),
    [data.cards, allowed, hidden],
  );

  const onOption = (card: FeedCard, option: PostOption) => {
    const link = createURL("/posts/" + card.id);
    setNotice("");
    switch (option) {
      case "send":
        setSendPostId(card.id);
        break;
      case "share":
        shareMutation.mutate({ postId: card.id });
        if (Platform.OS === "web")
          Clipboard.setStringAsync(link)
            .then(() => setNotice("Post link copied."))
            .catch(() => setNotice("Could not copy the link."));
        else
          Share.share({ message: link }).catch(() =>
            setNotice("Could not share the post."),
          );
        break;
      case "save":
        saveMutation.mutate({ postId: card.id });
        break;
      case "link":
        Clipboard.setStringAsync(link)
          .then(() => setNotice("Post link copied."))
          .catch(() => setNotice("Could not copy the link."));
        break;
      case "mute":
        muteMutation.mutate({ postId: card.id });
        break;
      case "seeless":
        setHidden((h) => new Set(h).add(card.id));
        break;
      case "report":
        setDialog({ type: "report", title: "Report post", postId: card.id });
        break;
      case "disconnect":
        if (card.authorId)
          setDialog({
            type: "disconnect",
            title: "Disconnect from " + card.name + "?",
            authorId: card.authorId,
          });
        break;
      case "edit":
        if (card.postType === "work")
          router.push(("/work/" + card.id + "/edit") as any);
        else if (
          card.event &&
          typeof card.event === "object" &&
          "eventId" in card.event
        )
          router.push(("/events/" + card.event.eventId + "/edit") as any);
        else if (card.postType === "article")
          router.push(("/blogs/" + card.id + "/edit") as any);
        else router.push(("/posts/" + card.id + "/edit") as any);
        break;
      case "delete":
        setDialog({ type: "delete", title: "Delete post?", postId: card.id });
        break;
    }
  };

  return (
    <>
      {actionError ? (
        <Text
          accessibilityRole="alert"
          style={{
            marginHorizontal: HOME.side,
            marginTop: 8,
            fontSize: 13,
            color: "#ce2c31",
          }}
        >
          {actionErrorMessage}
        </Text>
      ) : null}
      <Notice message={notice} />
      <BottomSheet visible={!!dialog} onClose={() => setDialog(null)}>
        <View style={{ padding: 20, gap: 16 }}>
          <Label size={20}>{dialog?.title}</Label>
          {dialog?.type === "report" ? (
            REPORT_REASONS.map((reason) => (
              <Pill
                key={reason}
                label={reason}
                tone="gray"
                disabled={reportMutation.isPending}
                onPress={() =>
                  reportMutation.mutate(
                    { postId: dialog.postId!, reason },
                    {
                      onSuccess: () => {
                        setDialog(null);
                        setNotice("Post reported.");
                      },
                    },
                  )
                }
              />
            ))
          ) : dialog?.type === "disconnect" ? (
            <>
              <Text style={{ fontSize: 14, color: HOME.muted }}>
                You can send a new connection request later.
              </Text>
              <Pill
                label="Disconnect"
                tone="red"
                disabled={disconnect.isPending}
                onPress={() => {
                  if (dialog.authorId && !disconnect.isPending)
                    disconnect.mutate(dialog.authorId);
                }}
              />
            </>
          ) : dialog?.type === "delete" ? (
            <>
              <Text style={{ fontSize: 14, color: HOME.muted }}>
                This can’t be undone.
              </Text>
              <Pill
                label="Delete post"
                tone="red"
                disabled={deleteMutation.isPending}
                onPress={() =>
                  deleteMutation.mutate(
                    { postId: dialog.postId! },
                    { onSuccess: () => setDialog(null) },
                  )
                }
              />
            </>
          ) : null}
          <Notice
            message={actionError instanceof Error ? actionError.message : ""}
            error
          />
          <Pill label="Close" tone="gray" onPress={() => setDialog(null)} />
        </View>
      </BottomSheet>
      <SendPostSheet
        postId={sendPostId}
        onClose={() => setSendPostId(null)}
        onSent={() => {
          setSendPostId(null);
          setNotice("Post sent.");
        }}
      />
      <PostOptionsSheet
        visible={!!optionsFor}
        own={!!optionsFor && optionsFor.authorId === userId}
        saved={optionsFor?.isSaved}
        connected={optionsFor?.connectionState === "accepted"}
        onClose={() => setOptionsFor(null)}
        onChoose={(o) => optionsFor && onOption(optionsFor, o)}
      />

      <FlatList<FeedCard>
        data={cards}
        keyExtractor={(item) => item.id}
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingBottom: 24, flexGrow: 1 }}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        removeClippedSubviews={false}
        initialNumToRender={4}
        windowSize={7}
        ListHeaderComponent={
          isRefetchError ? (
            <View
              accessibilityRole="alert"
              style={{ padding: HOME.side, backgroundColor: "#fff8e8", gap: 8 }}
            >
              <Text style={{ fontSize: 13, lineHeight: 20, color: HOME.dark }}>
                Could not refresh your feed. Your loaded posts are still here.
              </Text>
              <FeedButton
                label="Refresh again"
                secondary
                onPress={() => {
                  void refetch();
                }}
              />
            </View>
          ) : null
        }
        ListEmptyComponent={
          <FeedEmptyState
            filtered={!!filter}
            hiddenAll={!filter && data.cards.length > 0}
            onRestore={() => setHidden(new Set())}
            moreAvailable={!!hasNextPage}
            onClear={onClearFilter}
            onCreate={() => router.push("/posts/new")}
            onExplore={() => router.push("/(tabs)/community")}
          />
        }
        ListFooterComponent={
          isFetchingNextPage ? (
            <View
              accessibilityLabel="Loading more posts"
              style={{ paddingVertical: 24 }}
            >
              <ActivityIndicator color={HOME.blue} />
            </View>
          ) : hasNextPage ? (
            <View
              style={{
                paddingHorizontal: HOME.side,
                paddingVertical: 20,
                alignItems: "center",
                gap: 8,
              }}
            >
              {isFetchNextPageError ? (
                <Text
                  accessibilityRole="alert"
                  style={{ color: HOME.muted, fontSize: 13 }}
                >
                  More posts could not load. Try again.
                </Text>
              ) : null}
              <FeedButton
                label={
                  isFetchNextPageError
                    ? "Retry loading posts"
                    : "Load more posts"
                }
                secondary
                onPress={() => {
                  void fetchNextPage();
                }}
              />
            </View>
          ) : cards.length > 0 ? (
            <View style={{ paddingVertical: 24, alignItems: "center", gap: 6 }}>
              <Text
                style={{
                  color: HOME.dark,
                  fontSize: 14,
                  fontFamily: "Graphik-Medium",
                }}
              >
                You are all caught up
              </Text>
              <Text style={{ color: HOME.muted, fontSize: 13 }}>
                Pull down to refresh your feed.
              </Text>
              <FeedButton
                label={isRefetching ? "Refreshing..." : "Refresh feed"}
                secondary
                disabled={isRefetching}
                onPress={() => {
                  void refetch();
                }}
              />
            </View>
          ) : (
            <View style={{ paddingVertical: 16, alignItems: "center" }}>
              <FeedButton
                label={isRefetching ? "Refreshing..." : "Refresh feed"}
                secondary
                disabled={isRefetching}
                onPress={() => {
                  void refetch();
                }}
              />
            </View>
          )
        }
        refreshControl={
          <RefreshControl
            refreshing={isRefetching && !isFetchingNextPage}
            tintColor={HOME.blue}
            colors={[HOME.blue]}
            onRefresh={() => refetch()}
          />
        }
        onEndReachedThreshold={0.4}
        onEndReached={() => {
          if (hasNextPage && !isFetchingNextPage && !isFetchNextPageError)
            void fetchNextPage();
        }}
        renderItem={({ item }) => (
          <FeedPostCard
            card={item}
            currentUserId={userId}
            connectionBusy={
              connect.isPending && connect.variables === item.authorId
            }
            repostBusy={repostMutation.isPending}
            reactionBusy={
              reactMutation.isPending &&
              reactMutation.variables?.postId === item.id
            }
            onReact={(reactionType) => {
              if (!reactMutation.isPending)
                reactMutation.mutate({ postId: item.id, reactionType });
            }}
            onComment={() => router.push(`/posts/${item.id}/comments`)}
            onRepost={() => {
              if (!repostMutation.isPending)
                repostMutation.mutate({ postId: item.id });
            }}
            onConnect={() => {
              if (item.authorId && !connect.isPending)
                connect.mutate(item.authorId);
            }}
            onMore={() => setOptionsFor(item)}
          />
        )}
      />
    </>
  );
}

export default function HomeFeedScreen() {
  const { user } = useAuth();
  const [filter, setFilter] = useState<string | null>(null);
  const [filterOpen, setFilterOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [unavailableChoice, setUnavailableChoice] = useState("");
  const onAddChoose = (choice: AddNewChoice) => {
    if (choice === "post") router.push("/posts/new");
    else if (choice === "work") router.push("/work/new");
    else if (choice === "blog") router.push("/blogs/new" as any);
    else if (choice === "event") router.push("/events/new");
    else if (choice === "podcast") router.push("/podcasts/new" as any);
    else if (choice === "product") router.push("/products/new" as any);
    else setUnavailableChoice(SOON[choice] + " is not available yet");
  };
  const unreadMessages = useTotalUnreadMessages(useSocketEvent);
  const unreadNotifications = useNotificationCount(useSocketEvent);

  return (
    <View style={{ flex: 1, backgroundColor: "#ffffff" }}>
      <HomeHeader
        firstName={user?.firstName}
        lastName={user?.lastName}
        avatarUrl={user?.avatarUrl}
        unreadNotifications={unreadNotifications}
        unreadMessages={unreadMessages}
        onProfile={() => router.push("/profile")}
        onSearch={() => router.push("/search" as any)}
        onNotifications={() => router.push("/notifications")}
        onMessages={() => router.push("/messages")}
      />

      <FilterBar
        filter={filter}
        onOpenFilter={() => setFilterOpen(true)}
        onOpenAdd={() => setAddOpen(true)}
      />
      <QueryBoundary
        key={user?.id}
        pending={<FeedSkeleton />}
        fallback={(_error, reset) => <FeedUnavailable onRetry={reset} />}
      >
        <FeedList
          userId={user?.id}
          filter={filter}
          onClearFilter={() => setFilter(null)}
        />
      </QueryBoundary>
      <FeedFilterSheet
        visible={filterOpen}
        active={filter}
        onSelect={setFilter}
        onClose={() => setFilterOpen(false)}
      />
      <AddNewSheet
        visible={addOpen}
        onClose={() => setAddOpen(false)}
        onChoose={onAddChoose}
      />
      <BottomSheet
        visible={!!unavailableChoice}
        onClose={() => setUnavailableChoice("")}
      >
        <View style={{ padding: 20, gap: 16 }}>
          <Label size={20}>{unavailableChoice}</Label>
          <Pill
            label="Close"
            tone="gray"
            onPress={() => setUnavailableChoice("")}
          />
        </View>
      </BottomSheet>
    </View>
  );
}
