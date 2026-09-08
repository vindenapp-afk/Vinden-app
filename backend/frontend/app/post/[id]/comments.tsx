/**
 * Comments — Figma 4068:5025 (frame "Comment" 4038:12890, sheet "Option" 4068:5796).
 * A bottom sheet over the post: drag handle + title, a scrollable list of CommentItem,
 * and a pinned composer (avatar + input + send). Wired to the engagement API:
 * GET /posts/:id/comments (list), POST /posts/:id/comments (add),
 * POST|DELETE /comments/:id/like (like). Comments are shown flat (top-level); "Reply"
 * pre-fills an @name into the composer.
 */
import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  TextInput,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';
import { useUser } from '@clerk/clerk-expo';
import { useTheme } from '@shopify/restyle';
import { Box, Text, IconButton } from '@hatch/ui';
import type { Theme } from '@hatch/ui';
import { CircleAvatar } from '@/components/home/CircleAvatar';
import { CommentItem, type Comment } from '@/components/home/CommentItem';
import { useEngagement, mapComment } from '@/lib/engagement';
import { useApiClient } from '@/lib/api';
import { useProfile } from '@/lib/profile';
import { ReportSheet } from '@/components/moderation/ReportSheet';

export default function CommentsScreen() {
  const theme = useTheme<Theme>();
  const { id } = useLocalSearchParams<{ id: string }>();
  const postId = String(id);
  const { user } = useUser();
  const composerName = user?.firstName || user?.username || 'You';
  const { listComments, addComment, likeComment, unlikeComment, deleteComment, reportComment } =
    useEngagement();
  const { get } = useApiClient();
  const { me } = useProfile();

  const [comments, setComments] = useState<Comment[]>([]);
  const [loading, setLoading] = useState(true);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [myId, setMyId] = useState<string | null>(null);
  const [postAuthorId, setPostAuthorId] = useState<string | null>(null);
  const [reportingId, setReportingId] = useState<string | null>(null);
  const canSend = text.trim().length > 0 && !sending;

  useEffect(() => {
    me()
      .then((m) => setMyId(m.id))
      .catch(() => {});
  }, [me]);

  const load = useCallback(async () => {
    try {
      // Fetch the post's author alongside comments so we can badge the author's own comments.
      const [postRes, res] = await Promise.all([
        get(`/posts/${postId}`).catch(() => null),
        listComments(postId),
      ]);
      const authorId = (postRes as { author?: { id?: string } } | null)?.author?.id ?? null;
      setPostAuthorId(authorId);
      setComments(
        res.comments
          .map(mapComment)
          .map((c) => ({ ...c, isAuthor: !!authorId && c.authorId === authorId })),
      );
    } catch {
      setComments([]);
    } finally {
      setLoading(false);
    }
  }, [get, listComments, postId]);

  useEffect(() => {
    load();
  }, [load]);

  const send = async () => {
    const body = text.trim();
    if (!body || sending) return;
    setSending(true);
    try {
      const created = mapComment(await addComment(postId, body));
      setComments((cs) => [...cs, { ...created, isAuthor: !!postAuthorId && created.authorId === postAuthorId }]);
      setText('');
    } catch (e: any) {
      Alert.alert('Could not comment', e?.message ?? 'Please try again.');
    } finally {
      setSending(false);
    }
  };

  const toggleLike = (comment: Comment) => {
    const nowLiked = !comment.likedByViewer;
    const delta = nowLiked ? 1 : -1;
    setComments((cs) =>
      cs.map((c) =>
        c.id === comment.id ? { ...c, likedByViewer: nowLiked, likes: c.likes + delta } : c,
      ),
    );
    const p = nowLiked ? likeComment(comment.id) : unlikeComment(comment.id);
    p.catch((e: any) => {
      // Revert the optimistic update on failure.
      setComments((cs) =>
        cs.map((c) =>
          c.id === comment.id ? { ...c, likedByViewer: !nowLiked, likes: c.likes - delta } : c,
        ),
      );
      Alert.alert('Could not update like', e?.message ?? 'Please try again.');
    });
  };

  /** The comment overflow menu: your own comment can be deleted, anyone else's reported. */
  const openOptions = (comment: Comment) => {
    const isMine = !!myId && comment.authorId === myId;
    if (isMine) {
      Alert.alert('Your comment', undefined, [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => {
            const snapshot = comments;
            setComments((cs) => cs.filter((c) => c.id !== comment.id));
            deleteComment(comment.id).catch((e: any) => {
              setComments(snapshot); // put it back — the server still has it
              Alert.alert('Could not delete', e?.message ?? 'Please try again.');
            });
          },
        },
      ]);
      return;
    }
    Alert.alert('Comment', undefined, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Report', style: 'destructive', onPress: () => setReportingId(comment.id) },
    ]);
  };

  return (
    <Box flex={1} justifyContent="flex-end" style={{ backgroundColor: 'rgba(0,0,0,0.4)' }}>
      {/* Backdrop */}
      <Pressable
        onPress={() => router.back()}
        accessibilityRole="button"
        accessibilityLabel="Dismiss"
        style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}
      />

      <Box
        backgroundColor="bg"
        borderTopLeftRadius={6}
        borderTopRightRadius={6}
        overflow="hidden"
        style={{ height: '88%' }}
      >
        <SafeAreaView style={{ flex: 1 }} edges={['bottom']}>
          <KeyboardAvoidingView
            style={{ flex: 1 }}
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          >
            {/* Drag handle + title */}
            <Box alignItems="center" paddingTop={3} paddingBottom={2}>
              <Box width={40} height={5} borderRadius="full" backgroundColor="surfaceActive" />
            </Box>
            <Box paddingHorizontal={4} paddingBottom={2} borderBottomWidth={1} borderColor="border">
              <Text variant="title">Comments</Text>
            </Box>

            <FlatList removeClippedSubviews={false}
              data={comments}
              keyExtractor={(c) => c.id}
              renderItem={({ item }) => (
                <CommentItem
                  comment={item}
                  onReply={() => setText((t) => (t.trim() ? t : `@${item.name.split(' ')[0]} `))}
                  onLike={() => toggleLike(item)}
                  onMore={() => openOptions(item)}
                />
              )}
              showsVerticalScrollIndicator={false}
              ItemSeparatorComponent={() => <Box height={1} backgroundColor="border" />}
              ListEmptyComponent={
                loading ? (
                  <Box padding={8} alignItems="center">
                    <ActivityIndicator color={theme.colors.accent} />
                  </Box>
                ) : (
                  <Box padding={8} alignItems="center" gap={1}>
                    <Text variant="bodyStrong">No comments yet</Text>
                    <Text variant="caption" color="textMuted">
                      Be the first to comment.
                    </Text>
                  </Box>
                )
              }
            />

            {/* Composer */}
            <Box
              flexDirection="row"
              alignItems="center"
              gap={3}
              paddingHorizontal={4}
              paddingVertical={2}
              borderTopWidth={1}
              borderColor="border"
            >
              <CircleAvatar size={32} name={composerName} uri={user?.imageUrl} />
              <Box
                flex={1}
                flexDirection="row"
                alignItems="center"
                gap={2}
                borderWidth={1}
                borderColor="border"
                borderRadius="full"
                paddingHorizontal={3}
                paddingVertical={1}
              >
                <TextInput
                  placeholder="Add a comment…"
                  placeholderTextColor={theme.colors.textSubtle}
                  value={text}
                  onChangeText={setText}
                  accessibilityLabel="Add a comment"
                  style={{
                    flex: 1,
                    fontSize: 14,
                    lineHeight: 20,
                    color: theme.colors.text,
                    paddingVertical: 6,
                  }}
                />
              </Box>
              <IconButton
                name="send"
                accessibilityLabel="Send comment"
                variant="solid"
                color="accent"
                size={2}
                disabled={!canSend}
                onPress={send}
              />
            </Box>
          </KeyboardAvoidingView>
        </SafeAreaView>
      </Box>

      <ReportSheet
        visible={!!reportingId}
        title="Report comment"
        onClose={() => setReportingId(null)}
        onSubmit={async (reason, detail) => {
          if (!reportingId) return;
          await reportComment(reportingId, reason, detail);
          Alert.alert('Report sent', 'Thanks — our team will take a look.');
        }}
      />
    </Box>
  );
}
