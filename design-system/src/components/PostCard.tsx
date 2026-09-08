/**
 * PostCard — a single post in the Hatch feed.
 * Composed of: Avatar, Text, Icon, Card. Handles loading + no-image states.
 * Spec: specs/components/post-card.md
 */
import React from 'react';
import { Image } from 'react-native';
import { useTheme } from '@shopify/restyle';
import { Theme } from '../theme/theme';
import { Box } from '../atoms/Box';
import { Text } from '../atoms/Text';
import { Avatar } from '../atoms/Avatar';
import { IconButton } from '../atoms/IconButton';

export type PostCardProps = {
  author: { name: string; avatarUri?: string };
  timeAgo: string;
  body: string;
  imageUri?: string;
  likes?: number;
  comments?: number;
  loading?: boolean;
  onLike?: () => void;
  onComment?: () => void;
  onShare?: () => void;
  onMore?: () => void;
};

function Skeleton() {
  return (
    <Box backgroundColor="surface" borderRadius={3} padding={4} gap={4}>
      <Box flexDirection="row" alignItems="center" gap={3}>
        <Box width={40} height={40} borderRadius="full" backgroundColor="surfaceActive" />
        <Box gap={2}>
          <Box width={120} height={12} borderRadius={1} backgroundColor="surfaceActive" />
          <Box width={64} height={10} borderRadius={1} backgroundColor="surfaceActive" />
        </Box>
      </Box>
      <Box width="100%" height={12} borderRadius={1} backgroundColor="surfaceActive" />
      <Box width="80%" height={12} borderRadius={1} backgroundColor="surfaceActive" />
    </Box>
  );
}

export function PostCard(props: PostCardProps) {
  const theme = useTheme<Theme>();
  const { author, timeAgo, body, imageUri, likes = 0, comments = 0, loading, onLike, onComment, onShare, onMore } = props;

  if (loading) return <Skeleton />;

  return (
    <Box backgroundColor="surface" borderRadius={3} padding={4} gap={4}>
      {/* Header row */}
      <Box flexDirection="row" alignItems="center" gap={3}>
        <Avatar uri={author.avatarUri} name={author.name} size="md" />
        <Box flex={1}>
          <Text variant="bodyStrong">{author.name}</Text>
          <Text variant="caption" color="textMuted">{timeAgo}</Text>
        </Box>
        <IconButton name="more" accessibilityLabel="More options" onPress={onMore} />
      </Box>

      {/* Body — long text wraps, never overflows */}
      <Text variant="body">{body}</Text>

      {/* Optional media */}
      {imageUri ? (
        <Image
          source={{ uri: imageUri }}
          style={{ width: '100%', aspectRatio: 1.5, borderRadius: theme.borderRadii['3'] }}
        />
      ) : null}

      {/* Actions row */}
      <Box flexDirection="row" alignItems="center" gap={6}>
        <IconButton name="heart" accessibilityLabel={`Like, ${likes} likes`} count={likes} onPress={onLike} />
        <IconButton name="comment" accessibilityLabel={`Comment, ${comments} comments`} count={comments} onPress={onComment} />
        <IconButton name="share" accessibilityLabel="Share" onPress={onShare} />
      </Box>
    </Box>
  );
}

export default PostCard;
