import {
  useSuspenseQuery,
  useSuspenseInfiniteQuery,
  useMutation,
  useQueryClient,
  usePrefetchQuery,
} from "@tanstack/react-query";
import { useApi } from "./ApiProvider";
import { mapFeedItemToCard } from "./feed";
import { feedKeys } from "./feed.hooks";
import {
  getPost,
  listComments,
  addComment as addCommentReq,
  likeComment,
  unlikeComment,
  deleteComment as deleteCommentReq,
  reportComment as reportCommentReq,
  react,
  unreact,
  toggleSave,
  toggleRepost,
  sharePost,
  reportPost as reportPostReq,
  muteAuthor,
  deletePost as deletePostReq,
  mapComment,
} from "./engagement";

// Ported from frontend/src/services/engagement.hooks.js.
export const postKeys = {
  detail: (id: string) => ["post", id],
  comments: (id: string) => ["post", id, "comments"],
};

/** Single post (suspense). Mapped to the same card shape as the feed. */
export function usePost(id: string) {
  const client = useApi();
  return useSuspenseQuery({
    queryKey: postKeys.detail(id),
    queryFn: () => getPost(client, id),
    select: (raw) => mapFeedItemToCard(raw),
  });
}

/** Threaded comments for a post (suspense, infinite). */
const selectComments = (data: any) => ({
  comments: data.pages.flatMap((p: any) => (p.comments ?? []).map(mapComment)),
});
export function useComments(postId: string) {
  const client = useApi();
  return useSuspenseInfiniteQuery({
    queryKey: postKeys.comments(postId),
    queryFn: ({ pageParam }: { pageParam?: string }) =>
      listComments(client, postId, pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last: any) => last?.nextCursor ?? undefined,
    select: selectComments,
  });
}

/** Warm the post concurrently with the infinite comments request. */
export function usePostThread(postId: string) {
  const client = useApi();
  usePrefetchQuery({
    queryKey: postKeys.detail(postId),
    queryFn: () => getPost(client, postId),
  });
  const comments = useComments(postId);
  const post = usePost(postId);
  return { comments, post: post.data };
}

/** Actions on one post + its comments. */
export function usePostActions(postId: string) {
  const client = useApi();
  const qc = useQueryClient();
  const invalidate = () => {
    qc.invalidateQueries({ queryKey: postKeys.detail(postId) });
    qc.invalidateQueries({ queryKey: feedKeys.all });
  };
  const invalidateComments = () => {
    qc.invalidateQueries({ queryKey: postKeys.comments(postId) });
    invalidate();
  };

  const reactMutation = useMutation({
    mutationFn: (reactionType: string | null) =>
      reactionType
        ? react(client, postId, reactionType)
        : unreact(client, postId),
    onSettled: invalidate,
  });
  const toggleSaveMutation = useMutation({
    mutationFn: () => toggleSave(client, postId),
    onSettled: invalidate,
  });
  const toggleRepostMutation = useMutation({
    mutationFn: () => toggleRepost(client, postId),
    onSettled: invalidate,
  });
  const shareMutation = useMutation({
    mutationFn: () => sharePost(client, postId),
  });
  const reportMutation = useMutation({
    mutationFn: (reason: string) => reportPostReq(client, postId, reason),
  });
  const muteMutation = useMutation({
    mutationFn: () => muteAuthor(client, postId),
    onSettled: () => qc.invalidateQueries({ queryKey: feedKeys.all }),
  });
  const removeMutation = useMutation({
    mutationFn: () => deletePostReq(client, postId),
    onSuccess: () =>
      Promise.all([
        qc.invalidateQueries({ queryKey: feedKeys.all }),
        qc.invalidateQueries({ queryKey: ["profile"] }),
        qc.invalidateQueries({ queryKey: ["communities"] }),
        qc.invalidateQueries({ queryKey: ["blog"] }),
        qc.invalidateQueries({ queryKey: ["works"] }),
      ]),
  });

  const addCommentMutation = useMutation({
    mutationFn: ({
      text,
      parentCommentId,
    }: {
      text: string;
      parentCommentId?: string;
    }) => addCommentReq(client, postId, text, parentCommentId),
    onSuccess: invalidateComments,
  });
  const commentLikeMutation = useMutation({
    mutationFn: ({
      commentId,
      liked,
    }: {
      commentId: string;
      liked: boolean;
    }) =>
      liked ? unlikeComment(client, commentId) : likeComment(client, commentId),
    onSettled: () =>
      qc.invalidateQueries({ queryKey: postKeys.comments(postId) }),
  });
  const commentDeleteMutation = useMutation({
    mutationFn: (commentId: string) => deleteCommentReq(client, commentId),
    onSuccess: invalidateComments,
  });
  const commentReportMutation = useMutation({
    mutationFn: ({
      commentId,
      reason,
    }: {
      commentId: string;
      reason: string;
    }) => reportCommentReq(client, commentId, reason),
  });

  return {
    react: reactMutation,
    toggleSave: toggleSaveMutation,
    toggleRepost: toggleRepostMutation,
    share: shareMutation,
    report: reportMutation,
    mute: muteMutation,
    remove: removeMutation,
    addComment: addCommentMutation,
    commentLike: commentLikeMutation,
    commentDelete: commentDeleteMutation,
    commentReport: commentReportMutation,
  };
}
