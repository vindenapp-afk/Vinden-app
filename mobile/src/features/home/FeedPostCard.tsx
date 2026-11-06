import { useState } from "react";
import { Pressable, StyleSheet, View, useWindowDimensions } from "react-native";
import { router } from "expo-router";
import { Text } from "@hatch/ui";
import { FIcon } from "../../components/FIcon";
import { CheckGlyph } from "../onboarding/onbUi";
import { CircleAvatar, HOME } from "./homeUi";
import type { FeedCard } from "../../services/feed";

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

/**
 * Work or job card used by the community feed, the profile and post detail.
 * Actions: open, comment, save, and a "more" menu owned by the caller.
 */
export function FeedPostCard({
  card,
  saveBusy = false,
  onComment,
  onSave,
  onMore,
}: {
  card: FeedCard;
  saveBusy?: boolean;
  onComment: () => void;
  onSave?: () => void;
  onMore: () => void;
}) {
  const isWork = card.postType === "work";
  const title = card.title;
  const onOpen = () => {
    if (isWork) router.push(("/work/" + card.id) as any);
    else router.push(("/posts/" + card.id) as any);
  };
  const openProfile = () =>
    card.authorUsername &&
    router.push(("/profile/" + card.authorUsername) as any);
  return (
    <View style={styles.card}>
      <View style={styles.authorRow}>
        <Pressable
          disabled={!card.authorUsername}
          accessibilityRole="button"
          accessibilityLabel={"View " + card.name + "'s profile"}
          onPress={openProfile}
        >
          <CircleAvatar
            uri={card.avatarUrl}
            name={card.name}
            color={card.avatarColor}
            size={40}
          />
        </Pressable>
        <View style={styles.authorCopy}>
          <Pressable
            disabled={!card.authorUsername}
            accessibilityRole="button"
            accessibilityLabel={"View " + card.name + "'s profile"}
            onPress={openProfile}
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
            {isWork ? "WORK" : card.postType === "job" ? "JOB" : "POST"}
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
          ) : null}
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
        {onSave ? (
          <Pressable
            onPress={onSave}
            disabled={saveBusy}
            accessibilityRole="button"
            accessibilityLabel={card.isSaved ? "Unsave" : "Save"}
            accessibilityState={{
              disabled: saveBusy,
              busy: saveBusy,
              selected: card.isSaved,
            }}
            style={[styles.engagementAction, saveBusy && { opacity: 0.55 }]}
          >
            <FIcon
              name="bookmark"
              size={24}
              color={card.isSaved ? HOME.blue : HOME.dark}
            />
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    paddingTop: 12,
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
    fontSize: 14,
    lineHeight: 20,
    fontFamily: "Graphik-Medium",
    color: HOME.dark,
  },
  role: { fontSize: 12, lineHeight: 16, color: "#334155", marginTop: 1 },
  time: { fontSize: 11.5, lineHeight: 16, color: HOME.muted, marginTop: 0 },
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
  copyBlock: { marginHorizontal: HOME.side, marginTop: 8 },
  measureCopy: { position: "absolute", top: 0, left: 0, right: 0, opacity: 0 },
  body: { fontSize: 14, lineHeight: 20, color: "#334155" },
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
  titleBlock: { marginHorizontal: HOME.side, marginTop: 8 },
  typeLabel: {
    fontSize: 10,
    lineHeight: 16,
    letterSpacing: 0.8,
    fontFamily: "Graphik-Medium",
    color: HOME.muted,
  },
  title: {
    fontSize: 16,
    lineHeight: 22,
    fontFamily: "Graphik-Medium",
    color: HOME.dark,
    marginTop: 2,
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
});

export default FeedPostCard;
