import { useMediaUpload } from "../../services/media.hooks";
import { pickImage } from "../../utils/pickImage";
import { useEffect, useState } from "react";
import { Image, Pressable, ScrollView, Share, View } from "react-native";
import { router } from "expo-router";
import { Text } from "@hatch/ui";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import * as Clipboard from "expo-clipboard";
import { QueryBoundary } from "../../components/QueryBoundary";
import { BottomSheet } from "../../components/BottomSheet";
import { FIcon } from "../../components/FIcon";
import { useAuth } from "../../state/AuthProvider";
import { useApi } from "../../state/ApiProvider";
import {
  communityKeys,
  useCommunity,
  useCommunityFeed,
  useCommunityActions,
  useCommunityAdmin,
} from "../../services/communities.hooks";
import { useCommunityEvents } from "../../services/events.hooks";
import { useConnectionActions } from "../../services/connections.hooks";
import {
  react,
  unreact,
  toggleRepost,
  toggleSave,
} from "../../services/engagement";
import FeedPostCard from "../home/FeedPostCard";
import { CommunityReasonSheet } from "./CommunityReasonSheet";
import {
  C,
  CommunityArt,
  CommunityToast,
  CommunityAvatar,
  GlyphButton,
  Header,
  Label,
  Notice,
  Pill,
  SearchField,
} from "./communityUi";
function FeedTab({ id, query }: { id: string; query: string }) {
  const { user } = useAuth();
  const { data, hasNextPage, fetchNextPage, isFetchingNextPage } =
    useCommunityFeed(id);
  const client = useApi();
  const qc = useQueryClient();
  const { connect } = useConnectionActions();
  const [options, setOptions] = useState<any>(null);
  const [note, setNote] = useState("");
  const mutation = useMutation({
    mutationFn: ({
      postId,
      type,
      key,
    }: {
      postId: string;
      type: string;
      key?: string | null;
    }) =>
      type === "react"
        ? key
          ? react(client, postId, key)
          : unreact(client, postId)
        : type === "save"
          ? toggleSave(client, postId)
          : toggleRepost(client, postId),
    onSuccess: () => qc.invalidateQueries({ queryKey: communityKeys.feed(id) }),
  });
  const rows = data.cards.filter(
    (c) =>
      !query ||
      c.text.toLowerCase().includes(query.toLowerCase()) ||
      c.name.toLowerCase().includes(query.toLowerCase()),
  );
  return (
    <View>
      {mutation.error || connect.error ? (
        <View style={{ paddingHorizontal: 16 }}>
          <Notice
            error
            message={
              (mutation.error || connect.error)?.message || "Action failed."
            }
          />
        </View>
      ) : null}

      {!rows.length ? (
        <View style={{ padding: 16 }}>
          <Notice
            message={
              query ? "No matching posts." : "No posts yet in this community."
            }
          />
        </View>
      ) : (
        rows.map((card) => (
          <FeedPostCard
            key={card.id}
            card={card}
            currentUserId={user?.id}
            reactionBusy={
              mutation.isPending && mutation.variables?.postId === card.id
            }
            connectionBusy={
              connect.isPending && connect.variables === card.authorId
            }
            onReact={(key) =>
              mutation.mutate({ postId: card.id, type: "react", key })
            }
            onComment={() => router.push(`/posts/${card.id}/comments`)}
            onRepost={() =>
              mutation.mutate({ postId: card.id, type: "repost" })
            }
            onConnect={() => card.authorId && connect.mutate(card.authorId)}
            onMore={() => setOptions(card)}
          />
        ))
      )}
      {hasNextPage ? (
        <View style={{ padding: 16 }}>
          <Pill
            label={isFetchingNextPage ? "Loading…" : "Load more posts"}
            disabled={isFetchingNextPage}
            tone="soft"
            onPress={() => fetchNextPage()}
          />
        </View>
      ) : null}
      <BottomSheet visible={!!options} onClose={() => setOptions(null)}>
        <View style={{ padding: 16, gap: 16 }}>
          {["Save post", "Copy link", "Share"].map((label) => (
            <Pill
              key={label}
              label={label}
              tone="soft"
              onPress={() => {
                const card = options;
                setOptions(null);
                if (label === "Save post")
                  mutation.mutate({ postId: card.id, type: "save" });
                else if (label === "Copy link")
                  Clipboard.setStringAsync(`hatch://posts/${card.id}`).then(
                    () => setNote("Link copied."),
                  );
                else
                  Share.share({ message: `hatch://posts/${card.id}` }).catch(
                    () => setNote("Could not open sharing."),
                  );
              }}
            />
          ))}
        </View>
      </BottomSheet>
    </View>
  );
}
function EventsTab({ id, canHost }: { id: string; canHost: boolean }) {
  const { data } = useCommunityEvents(id);
  return (
    <View style={{ padding: 16, gap: 16 }}>
      {canHost ? (
        <Pill
          label="Host Event"
          tone="soft"
          onPress={() => router.push(`/community/${id}/event` as any)}
        />
      ) : null}
      {!data.events.length ? (
        <Notice message="No events from this community yet." />
      ) : (
        data.events.map((e: any) => (
          <Pressable
            key={e.id}
            accessibilityRole="button"
            onPress={() => router.push(`/events/${e.id}`)}
            style={{
              borderWidth: 1,
              borderColor: C.line,
              borderRadius: 12,
              overflow: "hidden",
            }}
          >
            <View
              style={{
                height: 120,
                backgroundColor: e.poster,
                justifyContent: "flex-end",
                padding: 16,
              }}
            >
              {e.posterUrl ? (
                <Image
                  source={{ uri: e.posterUrl }}
                  style={{ position: "absolute", inset: 0 }}
                />
              ) : null}
              <Text style={{ fontSize: 14, color: "#fff" }}>
                {e.posterDateBadge} · {e.posterTimeBadge}
              </Text>
            </View>
            <View style={{ padding: 16, gap: 8 }}>
              <Label size={18}>{e.title}</Label>
              <Text style={{ fontSize: 14, color: C.muted }}>
                {e.venue} · {e.attendeesLabel}
              </Text>
              <Text style={{ fontSize: 14, color: C.blue }}>View event →</Text>
            </View>
          </Pressable>
        ))
      )}
    </View>
  );
}
function CommunityView({ id }: { id: string }) {
  const { data: c } = useCommunity(id);
  const { user } = useAuth();
  const actions = useCommunityActions(id);
  const admin = useCommunityAdmin(id);
  const upload = useMediaUpload();
  const [coverBusy, setCoverBusy] = useState(false);
  const uploadCover = async () => {
    if (coverBusy) return;
    try {
      const photo = await pickImage();
      if (!photo) return;
      setCoverBusy(true);
      const media = await upload.mutateAsync({
        file: photo.blob,
        kind: "community_cover",
      });
      await admin.update.mutateAsync({ coverMediaId: media.mediaId });
      setNote("Cover updated.");
    } catch (e) {
      setNote(e instanceof Error ? e.message : "Could not upload cover.");
    } finally {
      setCoverBusy(false);
    }
  };
  const [tab, setTab] = useState("Feed");
  const [add, setAdd] = useState(false);
  const [more, setMore] = useState(false);
  const [mode, setMode] = useState<"leave" | "report" | null>(null);
  const [reasonError, setReasonError] = useState("");
  const [note, setNote] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState("");
  useEffect(() => {
    if (!note) return;
    const timer = setTimeout(() => setNote(""), 5000);
    return () => clearTimeout(timer);
  }, [note]);
  const isAdmin = c.myRole === "admin" || c.createdBy === user?.id;
  const canPanel = ["admin", "moderator", "analyst"].includes(c.myRole || "");
  const canPost =
    c.joined &&
    (c.whoCanPost === "everyone" ||
      isAdmin ||
      c.myRole === "moderator" ||
      c.isApprovedPoster);
  const canHost =
    c.joined &&
    c.eventsEnabled &&
    (c.eventAccess === "everyone" || isAdmin || c.myRole === "moderator");
  return (
    <View style={{ flex: 1, backgroundColor: "#fff" }}>
      <Header title={c.name} />
      <ScrollView contentContainerStyle={{ paddingBottom: 32 }}>
        <View>
          <CommunityArt community={c} detail />
          {isAdmin ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Upload community cover"
              disabled={coverBusy}
              onPress={uploadCover}
              style={{
                position: "absolute",
                top: 16,
                right: 16,
                width: 32,
                height: 32,
                borderRadius: 16,
                backgroundColor: C.chipBlueBg,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <FIcon name="image" size={20} color={C.blue} />
            </Pressable>
          ) : null}
        </View>
        <View
          style={{ paddingHorizontal: 16, marginTop: c.coverUrl ? -24 : 0 }}
        >
          {c.coverUrl ? <CommunityAvatar community={c} /> : null}
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 12,
              marginTop: 8,
            }}
          >
            <View style={{ flex: 1 }}>
              <Label size={20}>{c.name}</Label>
            </View>
            {canPost || canHost ? (
              <GlyphButton
                name="plus"
                label="Add to community"
                blue
                onPress={() => setAdd(true)}
              />
            ) : null}
            <GlyphButton
              name="dots"
              label="Community options"
              onPress={() => setMore(true)}
            />
          </View>
          <Text
            numberOfLines={3}
            style={{
              fontSize: 16,
              lineHeight: 24,
              color: C.dark,
              marginTop: 12,
            }}
          >
            {c.description}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="View members"
            onPress={() =>
              !c.limited && router.push(`/community/${id}/members`)
            }
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 8,
              marginTop: 16,
              marginBottom: 20,
            }}
          >
            <FIcon name="people" size={24} color={C.muted} />
            <Label>{c.memberCountLabel}</Label>
          </Pressable>

          {actions.join.error ? (
            <Notice error message={actions.join.error.message} />
          ) : null}
          {!c.joined ? (
            <View style={{ marginBottom: 16 }}>
              <Pill
                label={
                  c.joinRequestPending
                    ? "Request pending"
                    : actions.join.isPending
                      ? "Joining…"
                      : c.visibility === "private"
                        ? "Request to Join"
                        : "Join Community"
                }
                disabled={c.joinRequestPending || actions.join.isPending}
                onPress={() =>
                  actions.join.mutate(undefined, {
                    onSuccess: (result: any) =>
                      setNote(
                        result.status === "requested"
                          ? "Join request sent."
                          : `Welcome to ${c.name}! Works shared here now appear in your feed.`,
                      ),
                  })
                }
              />
            </View>
          ) : null}
        </View>
        {!c.limited ? (
          <>
            <View
              style={{
                minHeight: 48,
                borderBottomWidth: 1,
                borderBottomColor: C.line,
                paddingHorizontal: 16,
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
              }}
            >
              <View style={{ flexDirection: "row", gap: 16 }}>
                {["Feed", "Events", "About"].map((t) => (
                  <Pressable
                    key={t}
                    accessibilityRole="button"
                    onPress={() => setTab(t)}
                    style={{
                      height: 48,
                      borderBottomWidth: 1,
                      borderBottomColor: tab === t ? C.blue : "transparent",
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 4,
                    }}
                  >
                    <FIcon
                      name={
                        t === "Feed"
                          ? tab === t
                            ? "communityFeedActive"
                            : "communityFeed"
                          : t === "Events"
                            ? "communityEvents"
                            : "people"
                      }
                      size={20}
                      color={tab === t ? C.blue : C.muted}
                    />
                    <Text
                      style={{
                        fontSize: 16,
                        fontFamily: "Graphik-Medium",
                        color: tab === t ? C.blue : C.muted,
                      }}
                    >
                      {t}
                    </Text>
                  </Pressable>
                ))}
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Search community posts"
                onPress={() => setSearchOpen(!searchOpen)}
              >
                <FIcon name="search" size={24} color={C.dark} />
              </Pressable>
            </View>
            {searchOpen && tab === "Feed" ? (
              <View style={{ padding: 16 }}>
                <SearchField
                  value={query}
                  onChangeText={setQuery}
                  label="Search posts"
                />
              </View>
            ) : null}
            {tab === "Feed" ? (
              <QueryBoundary>
                <FeedTab id={id} query={query} />
              </QueryBoundary>
            ) : tab === "Events" ? (
              <QueryBoundary>
                <EventsTab id={id} canHost={canHost} />
              </QueryBoundary>
            ) : (
              <View style={{ padding: 16, gap: 24 }}>
                <Label size={20}>About</Label>
                <Text style={{ fontSize: 16, lineHeight: 24, color: C.dark }}>
                  {c.description || "No description yet."}
                </Text>
                <Label size={20}>Members</Label>
                <View
                  style={{
                    flexDirection: "row",
                    justifyContent: "space-between",
                  }}
                >
                  <Label>{c.memberCountLabel}</Label>
                  <Pill
                    label="View →"
                    tone="soft"
                    onPress={() => router.push(`/community/${id}/members`)}
                  />
                </View>
                {c.creator ? (
                  <>
                    <Label size={20}>Created By</Label>
                    <Text style={{ fontSize: 16, color: C.blue }}>
                      {c.creator.username
                        ? "@" + c.creator.username
                        : [c.creator.firstName, c.creator.lastName]
                            .filter(Boolean)
                            .join(" ")}
                      {c.createdAt
                        ? " on " + new Date(c.createdAt).toLocaleDateString()
                        : ""}
                    </Text>
                  </>
                ) : null}
                <Label size={20}>Visibility</Label>
                <Text style={{ fontSize: 16, color: C.dark }}>
                  {c.visibility === "public"
                    ? "Public — Anyone can find and view."
                    : "Private — Members only."}
                </Text>
                <Label size={20}>Who can post?</Label>
                <Text style={{ fontSize: 16, color: C.dark }}>
                  {c.whoCanPost === "everyone"
                    ? "Everyone"
                    : c.whoCanPost === "approved"
                      ? "Approved Members"
                      : "Only Admins"}
                </Text>
                <Label size={20}>Community Guidelines</Label>
                <Text style={{ fontSize: 16, lineHeight: 24, color: C.muted }}>
                  Please follow these rules to keep the space safe, respectful,
                  and engaging.
                </Text>
                {c.guidelines.length ? (
                  c.guidelines.map((g: string, i: number) => (
                    <View key={i} style={{ flexDirection: "row", gap: 12 }}>
                      <View
                        style={{
                          width: 22,
                          height: 22,
                          borderRadius: 11,
                          backgroundColor: C.gray,
                          alignItems: "center",
                        }}
                      >
                        <Text style={{ fontSize: 14, color: C.muted }}>
                          {i + 1}
                        </Text>
                      </View>
                      <Text
                        style={{
                          flex: 1,
                          fontSize: 16,
                          lineHeight: 24,
                          color: C.dark,
                        }}
                      >
                        {g}
                      </Text>
                    </View>
                  ))
                ) : (
                  <Notice message="No community guidelines yet." />
                )}
                <View style={{ flexDirection: "row", gap: 12 }}>
                  {c.joined ? (
                    <View style={{ flex: 1 }}>
                      <Pill
                        label="Leave community"
                        tone="red"
                        onPress={() => {
                          setReasonError("");
                          setMode("leave");
                        }}
                      />
                    </View>
                  ) : null}
                  {isAdmin ? (
                    <View style={{ flex: 1 }}>
                      <Pill
                        label="Edit"
                        tone="soft"
                        onPress={() =>
                          router.push(`/community/${id}/edit` as any)
                        }
                      />
                    </View>
                  ) : null}
                </View>
              </View>
            )}
          </>
        ) : (
          <View style={{ padding: 16 }}>
            <Notice message="Join this private community to see its posts and members." />
          </View>
        )}
      </ScrollView>
      <CommunityToast message={note} />
      <BottomSheet visible={add} onClose={() => setAdd(false)}>
        <View style={{ padding: 16, gap: 12 }}>
          {canPost ? (
            <Pill
              label="+ Create Post as Community"
              onPress={() => {
                setAdd(false);
                router.push(
                  `/posts/new?community=${id}&communityName=${encodeURIComponent(c.name)}` as any,
                );
              }}
            />
          ) : null}
          {canHost ? (
            <Pill
              label="Host Event"
              tone="soft"
              onPress={() => {
                setAdd(false);
                router.push(`/community/${id}/event` as any);
              }}
            />
          ) : null}
        </View>
      </BottomSheet>
      <BottomSheet visible={more} onClose={() => setMore(false)}>
        <View style={{ padding: 16, gap: 12 }}>
          {canPanel ? (
            <Pill
              label={
                isAdmin
                  ? "Admin Panel"
                  : c.myRole === "analyst"
                    ? "Analyst Panel"
                    : "Moderator Panel"
              }
              tone="soft"
              onPress={() => {
                setMore(false);
                router.push(`/community/${id}/panel` as any);
              }}
            />
          ) : null}
          {isAdmin ? (
            <Pill
              label="Edit Community"
              tone="soft"
              onPress={() => {
                setMore(false);
                router.push(`/community/${id}/edit` as any);
              }}
            />
          ) : null}
          {c.joined ? (
            <Pill
              label="Invite members"
              tone="soft"
              onPress={() => {
                setMore(false);
                router.push(`/community/${id}/invite` as any);
              }}
            />
          ) : null}
          <Pill
            label="Report an Issue"
            tone="red"
            onPress={() => {
              setMore(false);
              setReasonError("");
              setMode("report");
            }}
          />
          {c.joined ? (
            <Pill
              label="Leave community"
              tone="red"
              onPress={() => {
                setMore(false);
                setReasonError("");
                setMode("leave");
              }}
            />
          ) : null}
          <Pill
            label="Copy community link"
            tone="gray"
            onPress={() => {
              setMore(false);
              Clipboard.setStringAsync(`hatch://community/${id}`).then(() =>
                setNote("Community link copied."),
              );
            }}
          />
        </View>
      </BottomSheet>
      <CommunityReasonSheet
        key={mode || "closed"}
        mode={mode}
        onClose={() => setMode(null)}
        busy={actions.leave.isPending || actions.report.isPending}
        error={reasonError}
        onSubmit={async (reason, detail) => {
          setReasonError("");
          try {
            if (mode === "leave") {
              await actions.leave.mutateAsync(reason);
              setMode(null);
              router.replace("/(tabs)/community");
            } else {
              await actions.report.mutateAsync({ reason, detail });
              setMode(null);
              setNote("Your report has been sent.");
            }
          } catch (e) {
            setReasonError(
              e instanceof Error ? e.message : "Could not submit.",
            );
          }
        }}
      />
    </View>
  );
}
export default function CommunityDetailScreen({ id }: { id: string }) {
  return (
    <QueryBoundary key={id}>
      <CommunityView id={id} />
    </QueryBoundary>
  );
}
