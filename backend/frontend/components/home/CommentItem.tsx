/**
 * CommentItem — one comment thread. Figma "Comment Container" (4068:5800 / atoms 4052:7062).
 * Avatar (online) + name + optional "Author" tag + more, body text, a reaction row
 * (time · Reply … heart + count), and optional nested replies with a "Read more reply" row.
 * DS-composed; avatars/counts are placeholders.
 */
import React, { useState } from 'react';
import { Pressable } from 'react-native';
import { router } from 'expo-router';
import { Box, Text, Icon, Tag } from '@hatch/ui';
import { CircleAvatar } from '@/components/home/CircleAvatar';

export type CommentReply = {
  id: string;
  name: string;
  text: string;
  timeAgo: string;
  likes: number;
};

export type Comment = {
  id: string;
  authorId?: string; // lets the host decide between delete (own) and report
  name: string;
  username?: string; // opens the commenter's profile when known
  avatarUri?: string;
  text: string;
  timeAgo: string;
  likes: number;
  likedByViewer?: boolean;
  isAuthor?: boolean;
  replies?: CommentReply[];
};

function ReactionRow({
  timeAgo,
  likes,
  liked,
  onReply,
  onLike,
}: {
  timeAgo: string;
  likes: number;
  liked?: boolean;
  onReply?: () => void;
  onLike?: () => void;
}) {
  return (
    <Box flexDirection="row" alignItems="center" justifyContent="space-between" width="100%">
      <Box flexDirection="row" alignItems="center" gap={3}>
        <Text variant="label" color="textMuted">
          {timeAgo}
        </Text>
        {onReply ? (
          <Pressable
            onPress={onReply}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel="Reply"
          >
            <Text variant="label" color="textSubtle">
              Reply
            </Text>
          </Pressable>
        ) : null}
      </Box>
      <Pressable
        onPress={onLike}
        disabled={!onLike}
        hitSlop={6}
        accessibilityRole="button"
        accessibilityLabel={liked ? `Liked, ${likes}` : `Like, ${likes}`}
      >
        <Box flexDirection="row" alignItems="center" gap={2}>
          <Icon name="heart" size="md" color={liked ? 'accent' : 'textMuted'} />
          <Text variant="label" color={liked ? 'accent' : 'text'}>
            {String(likes)}
          </Text>
        </Box>
      </Pressable>
    </Box>
  );
}

function Header({
  name,
  isAuthor,
  onMore,
  onNamePress,
}: {
  name: string;
  isAuthor?: boolean;
  onMore?: () => void;
  onNamePress?: () => void;
}) {
  return (
    <Box flexDirection="row" alignItems="center" justifyContent="space-between" width="100%">
      <Box flexDirection="row" alignItems="center" gap={2}>
        <Pressable
          onPress={onNamePress}
          disabled={!onNamePress}
          hitSlop={4}
          accessibilityRole={onNamePress ? 'button' : undefined}
          accessibilityLabel={onNamePress ? `View ${name}'s profile` : undefined}
        >
          <Text variant="label">{name}</Text>
        </Pressable>
        {isAuthor ? (
          <Tag size="sm" selected>
            Author
          </Tag>
        ) : null}
      </Box>
      <Pressable
        onPress={onMore}
        hitSlop={6}
        accessibilityRole="button"
        accessibilityLabel="Comment options"
      >
        <Icon name="more" size="md" color="textMuted" />
      </Pressable>
    </Box>
  );
}

export function CommentItem({
  comment,
  onReply,
  onLike,
  onMore,
}: {
  comment: Comment;
  onReply?: () => void;
  onLike?: () => void;
  onMore?: () => void;
}) {
  const [showReplies, setShowReplies] = useState(false);
  const replies = comment.replies ?? [];
  const openAuthor = () => {
    if (!comment.username) return;
    router.push({ pathname: '/profile/[username]', params: { username: comment.username } });
  };

  return (
    <Box paddingHorizontal={4} paddingVertical={3} gap={1}>
      <Box flexDirection="row" gap={3} alignItems="flex-start">
        <Pressable
          onPress={openAuthor}
          disabled={!comment.username}
          accessibilityRole={comment.username ? 'button' : undefined}
          accessibilityLabel={comment.username ? `View ${comment.name}'s profile` : undefined}
        >
          <CircleAvatar size={32} name={comment.name} uri={comment.avatarUri} online />
        </Pressable>
        <Box flex={1} gap={1}>
          <Header name={comment.name} isAuthor={comment.isAuthor} onMore={onMore} onNamePress={comment.username ? openAuthor : undefined} />
          <Text variant="body" style={{ fontSize: 14, lineHeight: 20 }}>
            {comment.text}
          </Text>
          <ReactionRow
            timeAgo={comment.timeAgo}
            likes={comment.likes}
            liked={comment.likedByViewer}
            onReply={onReply}
            onLike={onLike}
          />
        </Box>
      </Box>

      {/* Replies (indented under the comment, aligned past the avatar) */}
      {replies.length > 0 ? (
        <Box paddingLeft={7} gap={2} paddingTop={2}>
          {showReplies
            ? replies.map((r) => (
                <Box key={r.id} flexDirection="row" gap={2} alignItems="flex-start">
                  <CircleAvatar size={24} name={r.name} online />
                  <Box flex={1} gap={1}>
                    <Header name={r.name} />
                    <Text variant="body" style={{ fontSize: 14, lineHeight: 20 }}>
                      {r.text}
                    </Text>
                    <ReactionRow timeAgo={r.timeAgo} likes={r.likes} />
                  </Box>
                </Box>
              ))
            : null}
          <Pressable
            onPress={() => setShowReplies((v) => !v)}
            hitSlop={6}
            accessibilityRole="button"
          >
            <Box flexDirection="row" alignItems="center" gap={2}>
              <Icon name={showReplies ? 'chevronUp' : 'chevronDown'} size="sm" color="textSubtle" />
              <Text variant="label" color="textSubtle">
                {showReplies
                  ? 'Hide replies'
                  : `Read more ${replies.length === 1 ? 'reply' : 'replies'}`}
              </Text>
            </Box>
          </Pressable>
        </Box>
      ) : null}
    </Box>
  );
}

export default CommentItem;
