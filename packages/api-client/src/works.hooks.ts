import {
  useSuspenseInfiniteQuery,
  useSuspenseQuery,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query";
import { useApi } from "./ApiProvider";
import {
  workFeed,
  getWork,
  listWorkVouches,
  vouchWork,
  unvouchWork,
  toggleSaveWork,
  myWorkAnalytics,
  mapWorkCard,
  mapWorkDetail,
} from "./works";

// Ported from apps/web/src/services/works.hooks.js.
export const workKeys = {
  all: ["works"],
  feed: (scope?: string, sort?: string) => [
    "works",
    "feed",
    scope ?? "discover",
    sort ?? "recommended",
  ],
  detail: (id: string) => ["works", "detail", id],
  vouches: (id: string) => ["works", id, "vouches"],
  analytics: () => ["works", "me", "analytics"],
};

/** The saved endpoint returns post DTOs, not feed items. Fetch work details to hydrate cards. */
export function useWorkLibrary(kind: "mine" | "saved", username: string) {
  const client = useApi();
  return useSuspenseInfiniteQuery({
    queryKey: ["works", "library", kind, username],
    initialPageParam: undefined as string | undefined,
    queryFn: async ({ pageParam }) => {
      const suffix = pageParam
        ? `?cursor=${encodeURIComponent(pageParam)}`
        : "";
      const page = await client.get(
        kind === "saved"
          ? `/posts/saved${suffix}`
          : `/profiles/${encodeURIComponent(username)}/posts${suffix}`,
      );
      const items = (page.posts ?? page.items ?? []).filter(
        (p: any) => p.postType === "work",
      );
      const works = await Promise.all(
        items.map(async (p: any) => {
          const detail = mapWorkDetail(await getWork(client, p.id));
          return {
            ...detail,
            workVerified: false,
            intents: detail.intents.map((i: any) => ({
              ...i,
              active: i.status === "open",
            })),
          };
        }),
      );
      return { works, nextCursor: page.nextCursor };
    },
    getNextPageParam: (last: any) => last.nextCursor ?? undefined,
    select: (data) => ({
      works: data.pages.flatMap((p) => p.works),
      isEmpty: data.pages.every((p) => !p.works.length),
    }),
  });
}

/** Creator analytics (`GET /me/work-analytics`). Suspense. */
export function useMyWorkAnalytics() {
  const client = useApi();
  return useSuspenseQuery({
    queryKey: workKeys.analytics(),
    queryFn: () => myWorkAnalytics(client),
  });
}

const selectWorkFeed = (data: any) => ({
  works: data.pages.flatMap((p: any) => (p.items ?? []).map(mapWorkCard)),
  fallback: data.pages[0]?.fallback ?? false,
  isEmpty:
    data.pages[0]?.isEmpty ??
    data.pages.every((p: any) => (p.items ?? []).length === 0),
});
export function useWorkFeed({
  scope = "discover",
  sort = "recommended",
}: { scope?: string; sort?: string } = {}) {
  const client = useApi();
  return useSuspenseInfiniteQuery({
    queryKey: workKeys.feed(scope, sort),
    queryFn: ({ pageParam }: { pageParam?: string }) =>
      workFeed(client, { scope, sort, cursor: pageParam }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last: any) => last?.nextCursor ?? undefined,
    select: selectWorkFeed,
  });
}

export function useWork(id: string) {
  const client = useApi();
  return useSuspenseQuery({
    queryKey: workKeys.detail(id),
    queryFn: () => getWork(client, id),
    select: mapWorkDetail,
  });
}

export function useWorkVouches(id: string) {
  const client = useApi();
  return useSuspenseInfiniteQuery({
    queryKey: workKeys.vouches(id),
    queryFn: ({ pageParam }: { pageParam?: string }) =>
      listWorkVouches(client, id, { cursor: pageParam }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last: any) => last?.nextCursor ?? undefined,
    select: (data) => ({
      vouches: data.pages.flatMap((p: any) => p.items ?? []),
    }),
  });
}

export function useWorkActions(id: string) {
  const client = useApi();
  const qc = useQueryClient();
  const key = workKeys.detail(id);
  const refresh = () => {
    qc.invalidateQueries({ queryKey: key });
    qc.invalidateQueries({ queryKey: workKeys.vouches(id) });
    qc.invalidateQueries({ queryKey: ["works", "feed"] });
    qc.invalidateQueries({ queryKey: ["works", "library"] });
    qc.invalidateQueries({ queryKey: workKeys.analytics() });
  };

  return {
    vouch: useMutation({
      mutationFn: ({ skill, note }: { skill: string; note?: string }) =>
        vouchWork(client, id, skill, note),
      onMutate: async ({ skill }: { skill: string; note?: string }) => {
        await qc.cancelQueries({ queryKey: key });
        const prev = qc.getQueryData(key);
        qc.setQueryData(key, (old: any) =>
          old && !old.myVouchedSkills?.includes(skill)
            ? { ...old, vouchCount: (old.vouchCount ?? 0) + 1 }
            : old,
        );
        return { prev };
      },
      onError: (_e: unknown, _v: { skill: string; note?: string }, ctx: any) =>
        ctx?.prev && qc.setQueryData(key, ctx.prev),
      onSettled: refresh,
    }),
    unvouch: useMutation({
      mutationFn: (skill: string) => unvouchWork(client, id, skill),
      onSettled: refresh,
    }),
    toggleSave: useMutation({
      mutationFn: () => toggleSaveWork(client, id),
      onMutate: async () => {
        await qc.cancelQueries({ queryKey: key });
        const prev = qc.getQueryData(key);
        qc.setQueryData(key, (old: any) =>
          old ? { ...old, isSaved: !old.isSaved } : old,
        );
        return { prev };
      },
      onError: (_e: unknown, _v: unknown, ctx: any) =>
        ctx?.prev && qc.setQueryData(key, ctx.prev),
      onSettled: refresh,
    }),
  };
}
