import { PublicationLink } from "./PublicationLink";
import { useState } from "react";
import {
  ActivityIndicator,
  Image,
  Pressable,
  StyleSheet,
  View,
  useWindowDimensions,
} from "react-native";
import { router } from "expo-router";
import { Text } from "@hatch/ui";
import { FIcon } from "../../components/FIcon";
import { CheckGlyph } from "../onboarding/onbUi";
import { CircleAvatar, HOME } from "./homeUi";
import { FeedMedia } from "./FeedMedia";
import { REACTION_KEYS } from "../../services/engagement";
import type { FeedCard } from "../../services/feed";

/* eslint-disable @typescript-eslint/no-require-imports */
const REACTION_ART: Record<string, number> = {
  like: require("../../../assets/home/react-like.png"),
  celebrate: require("../../../assets/home/react-celebrate.png"),
  support: require("../../../assets/home/react-support.png"),
  love: require("../../../assets/home/react-love.png"),
  insightful: require("../../../assets/home/react-insightful.png"),
  funny: require("../../../assets/home/react-funny.png"),
};

const REACTION_FALLBACK: Record<string, string> = {
  like: "👍",
  celebrate: "👏",
  support: "💚",
  love: "❤️",
  insightful: "💡",
  funny: "😂",
};
function ReactionArt({ reaction, size }: { reaction: string; size: number }) {
  const [loaded, setLoaded] = useState(false);
  return (
    <View
      accessibilityLabel={"Reaction " + reaction}
      style={{
        width: size,
        height: size,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      {!loaded ? (
        <Text style={{ fontSize: size * 0.85, lineHeight: size }}>
          {REACTION_FALLBACK[reaction] || "👍"}
        </Text>
      ) : null}
      <Image
        source={REACTION_ART[reaction]}
        onLoad={() => setLoaded(true)}
        onError={() => setLoaded(false)}
        style={{ width: size, height: size, position: "absolute" }}
      />
    </View>
  );
}
function ReactionPicker({ onSelect }: { onSelect: (key: string) => void }) {
  return (
    <View style={styles.picker}>
      {REACTION_KEYS.map((key) => (
        <Pressable
          key={key}
          onPress={() => onSelect(key)}
          style={styles.reactionChoice}
          accessibilityRole="button"
          accessibilityLabel={"React " + key}
        >
          <ReactionArt reaction={key} size={32} />
        </Pressable>
      ))}
    </View>
  );
}

function ConnectChip({
  state,
  busy,
  onPress,
}: {
  state: string;
  busy: boolean;
  onPress: () => void;
}) {
  if (["accepted", "connected", "self", "blocked"].includes(state)) return null;
  const pending = [
    "pending",
    "requested",
    "pending_sent",
    "pending_received",
  ].includes(state);
  return (
    <Pressable
      onPress={onPress}
      disabled={pending || busy}
      accessibilityState={{ disabled: pending || busy, busy }}
      accessibilityRole="button"
      accessibilityLabel={
        pending
          ? "Connection requested"
          : busy
            ? "Requesting connection"
            : "Connect"
      }
      style={styles.iconAction}
    >
      <View
        style={[
          styles.chip,
          { backgroundColor: pending ? "#e3f4ea" : HOME.chipBlueBg },
        ]}
      >
        {busy ? (
          <ActivityIndicator size="small" color={HOME.blueText} />
        ) : pending ? (
          <CheckGlyph size={15} color="#30a46c" />
        ) : (
          <FIcon name="plus" size={18} color={HOME.blueText} />
        )}
      </View>
    </Pressable>
  );
}

function PostCopy({ text }: { text: string }) {
  const [expanded, setExpanded] = useState(false);
  const [truncated, setTruncated] = useState(false);
  const { fontScale } = useWindowDimensions();
  return (
    <View style={styles.copyBlock}>
      <View
        pointerEvents="none"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={styles.measureCopy}
      >
        <Text
          style={styles.body}
          onLayout={({ nativeEvent }) =>
            setTruncated(nativeEvent.layout.height > 60 * fontScale + 1)
          }
        >
          {text}
        </Text>
      </View>
      <Text numberOfLines={expanded ? undefined : 3} style={styles.body}>
        {text}
      </Text>
      {truncated ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={expanded ? "Read less" : "Read more"}
          accessibilityState={{ expanded }}
          onPress={() => setExpanded((value) => !value)}
          style={styles.expandAction}
        >
          <Text style={styles.expandText}>
            {expanded ? "Read less" : "Read more"}
          </Text>
          <View
            style={{ transform: [{ rotate: expanded ? "180deg" : "0deg" }] }}
          >
            <FIcon name="arrowDown" size={16} color={HOME.dark} />
          </View>
        </Pressable>
      ) : null}
    </View>
  );
}

const compactCount = (n: number) =>
  n >= 1000000
    ? (n / 1000000).toFixed(n < 10000000 ? 1 : 0).replace(".0", "") + "m"
    : n >= 1000
      ? (n / 1000).toFixed(n < 10000 ? 1 : 0).replace(".0", "") + "k"
      : String(n);
type FeedEvent = {
  eventId?: string;
  title?: string;
  startAt?: string;
  timezone?: string;
  venue?: string;
  attendeeCount?: number;
};
function eventDate(event: FeedEvent) {
  if (!event.startAt || !Number.isFinite(new Date(event.startAt).getTime()))
    return "";
  try {
    return new Date(event.startAt).toLocaleString(undefined, {
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
      timeZone: event.timezone || "UTC",
    });
  } catch {
    return new Date(event.startAt).toLocaleDateString();
  }
}

export function FeedPostCard({
  card,
  currentUserId,
  connectionBusy = false,
  reactionBusy = false,
  repostBusy = false,
  onReact,
  onComment,
  onRepost,
  onConnect,
  onMore,
}: {
  card: FeedCard;
  currentUserId?: string;
  connectionBusy?: boolean;
  reactionBusy?: boolean;
  repostBusy?: boolean;
  onReact: (reactionType: string | null) => void;
  onComment: () => void;
  onRepost: () => void;
  onConnect: () => void;
  onMore: () => void;
}) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const { width } = useWindowDimensions();
  const own = !!currentUserId && card.authorId === currentUserId;
  const active = card.reaction ? REACTION_ART[card.reaction] : undefined;
  const event = card.event as FeedEvent | null;
  const isWork = card.postType === "work";
  const title = event?.title || card.title;
  const images = card.imageUris.length
    ? card.imageUris
    : card.image
      ? [card.image]
      : [];
  const onOpen = () => {
    if (isWork) router.push(("/work/" + card.id) as any);
    else if (card.postType === "article")
      router.push(("/blogs/" + card.id) as any);
    else if (event?.eventId) router.push(("/events/" + event.eventId) as any);
    else router.push(("/posts/" + card.id) as any);
  };
  return (
    <View style={[styles.card, { zIndex: pickerOpen ? 10 : 0 }]}>
      {pickerOpen ? (
        <Pressable
          accessibilityLabel="Dismiss reactions"
          onPress={() => setPickerOpen(false)}
          style={styles.dismissPicker}
        />
      ) : null}
      <View style={styles.authorRow}>
        <Pressable
          disabled={!card.authorUsername}
          accessibilityRole="button"
          accessibilityLabel={"View " + card.name + "'s profile"}
          onPress={() =>
            card.authorUsername &&
            router.push(("/profile/" + card.authorUsername) as any)
          }
        >
          <CircleAvatar
            uri={card.avatarUrl}
            name={card.name}
            color={card.avatarColor}
            size={width < 360 ? 56 : 64}
          />
        </Pressable>
        <View style={styles.authorCopy}>
          <Pressable
            disabled={!card.authorUsername}
            accessibilityRole="button"
            accessibilityLabel={"View " + card.name + "'s profile"}
            onPress={() =>
              card.authorUsername &&
              router.push(("/profile/" + card.authorUsername) as any)
            }
            style={{ flexDirection: "row", alignItems: "center", gap: 4 }}
          >
            <Text numberOfLines={1} style={styles.authorName}>
              {card.name}
            </Text>
            {card.isVerified ? (
              <View
                accessibilityLabel="Verified profile"
                style={styles.verified}
              >
                <CheckGlyph size={9} />
              </View>
            ) : null}
          </Pressable>
          {card.role ? (
            <Text numberOfLines={1} style={styles.role}>
              {card.role}
            </Text>
          ) : null}
          <Text style={styles.time}>{card.time}</Text>
        </View>
        <View style={styles.authorActions}>
          {!own && card.authorId ? (
            <ConnectChip
              state={card.connectionState}
              busy={connectionBusy}
              onPress={onConnect}
            />
          ) : null}
          <Pressable
            onPress={onMore}
            accessibilityRole="button"
            accessibilityLabel="More options"
            style={styles.iconAction}
          >
            <View style={[styles.chip, { backgroundColor: HOME.chipGrayBg }]}>
              <FIcon name="dots" size={20} color={HOME.dark} />
            </View>
          </Pressable>
        </View>
      </View>
      {title ? (
        <Pressable
          onPress={onOpen}
          accessibilityRole="button"
          accessibilityLabel={"Open " + title}
          style={styles.titleBlock}
        >
          <Text style={styles.typeLabel}>
            {isWork
              ? "WORK"
              : event
                ? "EVENT"
                : card.postType === "article"
                  ? "ARTICLE"
                  : card.postType === "podcast" ? "PODCAST" : card.postType === "product" ? "PRODUCT" : "POST"}
          </Text>
          <Text style={styles.title}>{title}</Text>
          {card.summary && card.summary !== card.text ? (
            <Text numberOfLines={3} style={[styles.body, { marginTop: 6 }]}>
              {card.summary}
            </Text>
          ) : null}
        </Pressable>
      ) : null}
      {card.text ? <PostCopy key={card.text} text={card.text} /> : null}
      {images.length > 0 ? (
        <FeedMedia key={images.join("|")} uris={images} onOpen={onOpen} />
      ) : null}
      <PublicationLink publication={card.publication} />
      {event ? (
        <Pressable
          onPress={onOpen}
          accessibilityRole="button"
          accessibilityLabel={"View event " + (event.title || "")}
          style={styles.eventDetails}
        >
          <View style={{ flex: 1, gap: 4 }}>
            {eventDate(event) ? (
              <Text style={styles.eventMeta}>{eventDate(event)}</Text>
            ) : null}
            {event.venue ? (
              <Text
                numberOfLines={1}
                style={[styles.eventMeta, { color: HOME.muted }]}
              >
                {event.venue}
              </Text>
            ) : null}
            {typeof event.attendeeCount === "number" ? (
              <Text style={[styles.eventMeta, { color: HOME.muted }]}>
                {compactCount(event.attendeeCount)} attending
              </Text>
            ) : null}
          </View>
          <View style={styles.eventButton}>
            <Text
              style={{
                fontSize: 13,
                fontFamily: "Graphik-Medium",
                color: HOME.blueText,
              }}
            >
              View event
            </Text>
          </View>
        </Pressable>
      ) : null}
      <View style={styles.actions}>
        <View style={styles.leftActions}>
          {isWork ? (
            <Pressable
              onPress={onOpen}
              accessibilityRole="button"
              accessibilityLabel="View work and vouches"
              style={styles.engagementAction}
            >
              <FIcon name="briefcase" size={24} color={HOME.blueText} />
              <Text style={[styles.count, { color: HOME.blueText }]}>
                View work
              </Text>
            </Pressable>
          ) : (
            <View style={{ position: "relative" }}>
              {pickerOpen ? (
                <ReactionPicker
                  onSelect={(key) => {
                    if (!reactionBusy) onReact(key);
                    setPickerOpen(false);
                  }}
                />
              ) : null}
              <Pressable
                onPress={() => {
                  setPickerOpen(false);
                  onReact(card.reaction ? null : "like");
                }}
                onLongPress={() => setPickerOpen((open) => !open)}
                delayLongPress={250}
                accessibilityRole="button"
                accessibilityLabel="React"
                accessibilityHint={
                  "Tap to like. Hold to choose a reaction. " +
                  card.likes +
                  " reactions."
                }
                aria-pressed={!!card.reaction}
                accessibilityState={{
                  selected: !!card.reaction,
                  disabled: reactionBusy,
                  busy: reactionBusy,
                }}
                disabled={reactionBusy}
                style={[
                  styles.engagementAction,
                  reactionBusy && { opacity: 0.55 },
                ]}
              >
                {active ? (
                  <ReactionArt
                    key={card.reaction}
                    reaction={card.reaction!}
                    size={24}
                  />
                ) : (
                  <FIcon name="like" size={26} color={HOME.dark} />
                )}
                <Text style={styles.count}>{compactCount(card.likes)}</Text>
              </Pressable>
            </View>
          )}
          <Pressable
            onPress={onComment}
            accessibilityRole="button"
            accessibilityLabel={"Comments, " + card.comments}
            style={styles.engagementAction}
          >
            <FIcon name="comment" size={26} color={HOME.dark} />
            <Text style={styles.count}>{compactCount(card.comments)}</Text>
          </Pressable>
        </View>
        <Pressable
          onPress={onRepost}
          disabled={repostBusy}
          accessibilityState={{
            disabled: repostBusy,
            busy: repostBusy,
            selected: card.isReposted,
          }}
          accessibilityRole="button"
          accessibilityLabel={"Reposts, " + card.reposts}
          style={[styles.engagementAction, repostBusy && { opacity: 0.55 }]}
        >
          <Text
            style={[
              styles.count,
              { color: card.isReposted ? HOME.blue : HOME.dark },
            ]}
          >
            {compactCount(card.reposts)}
          </Text>
          <FIcon
            name="repost"
            size={26}
            color={card.isReposted ? HOME.blue : HOME.dark}
          />
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    paddingTop: 16,
    borderBottomWidth: 1,
    borderBottomColor: HOME.line,
    backgroundColor: "#ffffff",
  },
  authorRow: {
    flexDirection: "row",
    paddingHorizontal: HOME.side,
    alignItems: "flex-start",
  },
  authorCopy: { flex: 1, marginLeft: 12, minWidth: 0, paddingTop: 2 },
  authorName: {
    flexShrink: 1,
    fontSize: 16,
    lineHeight: 24,
    fontFamily: "Graphik-Medium",
    color: HOME.dark,
  },
  role: { fontSize: 13, lineHeight: 18, color: "#60646c", marginTop: 2 },
  time: { fontSize: 12, lineHeight: 18, color: HOME.muted, marginTop: 1 },
  authorActions: { flexDirection: "row", marginLeft: 4, marginTop: -6 },
  iconAction: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  chip: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  verified: {
    backgroundColor: HOME.blue,
    width: 14,
    height: 14,
    borderRadius: 7,
    alignItems: "center",
    justifyContent: "center",
  },
  copyBlock: { marginHorizontal: HOME.side, marginTop: 14 },
  measureCopy: { position: "absolute", top: 0, left: 0, right: 0, opacity: 0 },
  body: { fontSize: 14, lineHeight: 20, color: HOME.dark },
  expandAction: {
    alignSelf: "flex-end",
    minHeight: 32,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingLeft: 12,
    marginTop: 2,
  },
  expandText: {
    fontSize: 14,
    lineHeight: 20,
    fontFamily: "Graphik-Medium",
    color: HOME.dark,
  },
  titleBlock: { marginHorizontal: HOME.side, marginTop: 14 },
  typeLabel: {
    fontSize: 10,
    lineHeight: 16,
    letterSpacing: 0.8,
    fontFamily: "Graphik-Medium",
    color: HOME.blueText,
  },
  title: {
    fontSize: 18,
    lineHeight: 25,
    fontFamily: "Graphik-Medium",
    color: HOME.dark,
    marginTop: 2,
  },
  eventDetails: {
    marginHorizontal: HOME.side,
    padding: 12,
    backgroundColor: "#f7f9ff",
    borderRadius: 8,
    marginTop: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  eventMeta: { fontSize: 12, lineHeight: 18, color: HOME.dark },
  eventButton: {
    paddingHorizontal: 12,
    minHeight: 36,
    justifyContent: "center",
    borderRadius: 18,
    backgroundColor: HOME.chipBlueBg,
  },
  actions: {
    marginTop: 6,
    marginBottom: 4,
    paddingHorizontal: HOME.side,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    zIndex: 2,
  },
  leftActions: { flexDirection: "row", alignItems: "center", gap: 12 },
  engagementAction: {
    minHeight: 44,
    minWidth: 44,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
  },
  count: {
    fontSize: 14,
    lineHeight: 22,
    fontFamily: "Graphik-Medium",
    color: HOME.dark,
  },
  picker: {
    position: "absolute",
    bottom: "100%",
    left: 0,
    marginBottom: 4,
    flexDirection: "row",
    padding: 4,
    borderRadius: 28,
    backgroundColor: "#ffffff",
    shadowColor: "#000000",
    shadowOpacity: 0.14,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 3 },
    elevation: 8,
    zIndex: 10,
  },
  reactionChoice: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  dismissPicker: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 1,
  },
});

export default FeedPostCard;
