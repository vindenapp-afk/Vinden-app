import {
  useSuspenseInfiniteQuery,
  useQueryClient,
  useMutation,
} from "@tanstack/react-query";
import { useApi } from "./ApiProvider";
import { fetchHomeFeed, mapFeedItemToCard } from "./feed";
import {
  react,
  unreact,
  toggleSave,
  toggleRepost,
  deletePost,
  sharePost,
  reportPost,
  muteAuthor,
} from "./engagement";

// Ported from frontend/src/services/feed.hooks.js. The backend home feed
// (GET /feed/home) is cursor-only, not filterable server-side.
export const feedKeys = {
  all: ["feed"],
  home: () => ["feed", "home"],
};

/** Infinite home feed; cards are pre-mapped to the PostCard prop shape. Suspends. */
const selectHomeFeed = (data: any) => ({
  cards: data.pages.flatMap((p: any) => (p.items ?? []).map(mapFeedItemToCard)),
  isEmpty:
    data.pages[0]?.isEmpty ??
    data.pages.every((p: any) => (p.items ?? []).length === 0),
});
export function useHomeFeed() {
  const client = useApi();
  return useSuspenseInfiniteQuery({
    queryKey: feedKeys.home(),
    queryFn: ({ pageParam }: { pageParam?: string }) =>
      fetchHomeFeed(client, { cursor: pageParam }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage: any) => lastPage?.nextCursor ?? undefined,
    select: selectHomeFeed,
  });
}

function patchCard(old: any, postId: string, fn: (view: any) => any) {
  if (!old?.pages) return old;
  return {
    ...old,
    pages: old.pages.map((page: any) => ({
      ...page,
      items: (page.items ?? []).map((item: any) => {
        if (item.id !== postId) return item;
        const view = {
          reaction: item.myReaction ?? null,
          likes: item.counts?.like ?? 0,
          reposts: item.counts?.repost ?? 0,
          isSaved: item.isSaved ?? false,
          isReposted: item.isReposted ?? false,
        };
        const next = fn(view);
        return {
          ...item,
          myReaction: next.reaction,
          isSaved: next.isSaved,
          isReposted: next.isReposted,
          counts: { ...item.counts, like: next.likes, repost: next.reposts },
        };
      }),
    })),
  };
}

function useCardMutation<TVars extends { postId: string }>(
  run: (client: ReturnType<typeof useApi>, vars: TVars) => Promise<any>,
  patch: (card: any, vars: TVars) => any,
) {
  const client = useApi();
  const qc = useQueryClient();
  const key = feedKeys.home();
  return useMutation({
    mutationFn: (vars: TVars) => run(client, vars),
    onMutate: async (vars: TVars) => {
      await qc.cancelQueries({ queryKey: key });
      const prev = qc.getQueryData(key);
      qc.setQueryData(key, (old: any) =>
        patchCard(old, vars.postId, (c) => patch(c, vars)),
      );
      return { prev };
    },
    onError: (_e: unknown, _v: TVars, ctx: any) =>
      ctx?.prev && qc.setQueryData(key, ctx.prev),
    onSettled: () => qc.invalidateQueries({ queryKey: key }),
  });
}

export function useReactMutation() {
  return useCardMutation(
    (
      client,
      { postId, reactionType }: { postId: string; reactionType: string | null },
    ) =>
      reactionType
        ? react(client, postId, reactionType)
        : unreact(client, postId),
    (c, { reactionType }) => {
      const had = !!c.reaction;
      const has = !!reactionType;
      const delta = has && !had ? 1 : !has && had ? -1 : 0;
      return {
        ...c,
        reaction: reactionType ?? null,
        likes: Math.max(0, c.likes + delta),
      };
    },
  );
}

export function useToggleSaveMutation() {
  return useCardMutation(
    (client, { postId }: { postId: string }) => toggleSave(client, postId),
    (c) => ({ ...c, isSaved: !c.isSaved }),
  );
}

export function useToggleRepostMutation() {
  return useCardMutation(
    (client, { postId }: { postId: string }) => toggleRepost(client, postId),
    (c) => ({
      ...c,
      isReposted: !c.isReposted,
      reposts: Math.max(0, c.reposts + (c.isReposted ? -1 : 1)),
    }),
  );
}

export function useDeletePostMutation() {
  const client = useApi();
  const qc = useQueryClient();
  const key = feedKeys.home();
  return useMutation({
    mutationFn: ({ postId }: { postId: string }) => deletePost(client, postId),
    onMutate: async ({ postId }: { postId: string }) => {
      await qc.cancelQueries({ queryKey: key });
      const prev = qc.getQueryData(key);
      qc.setQueryData(key, (old: any) =>
        old?.pages
          ? {
              ...old,
              pages: old.pages.map((p: any) => ({
                ...p,
                items: (p.items ?? []).filter((i: any) => i.id !== postId),
              })),
            }
          : old,
      );
      return { prev };
    },
    onError: (_e: unknown, _v: { postId: string }, ctx: any) =>
      ctx?.prev && qc.setQueryData(key, ctx.prev),
    onSettled: () => qc.invalidateQueries({ queryKey: key }),
  });
}

export function useSharePostMutation() {
  const client = useApi();
  return useMutation({
    mutationFn: ({ postId }: { postId: string }) => sharePost(client, postId),
  });
}

export function useReportPostMutation() {
  const client = useApi();
  return useMutation({
    mutationFn: ({ postId, reason }: { postId: string; reason: string }) =>
      reportPost(client, postId, reason),
  });
}

export function useMuteAuthorMutation() {
  const client = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ postId }: { postId: string }) => muteAuthor(client, postId),
    onSuccess: () => qc.invalidateQueries({ queryKey: feedKeys.all }),
  });
}
