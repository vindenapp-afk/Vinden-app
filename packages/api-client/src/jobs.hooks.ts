import {
  useSuspenseInfiniteQuery,
  useSuspenseQuery,
  useQuery,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query";
import { useApi } from "./ApiProvider";
import {
  listJobs,
  listSavedJobs,
  listAppliedJobs,
  getJob,
  saveJob,
  applyToJob,
  hideJob,
  reportJob,
  getJobPreferences,
  putJobPreferences,
  getJobResume,
  putJobResume,
  mapJobCard,
  mapJobDetail,
} from "./jobs";

// Ported from apps/web/src/services/jobs.hooks.js.
export const jobKeys = {
  all: ["jobs"],
  feed: () => ["jobs", "feed"],
  saved: () => ["jobs", "saved"],
  applied: () => ["jobs", "applied"],
  detail: (id: string) => ["jobs", "detail", id],
  preferences: () => ["jobs", "preferences"],
};

const selectJobList = (data: any) => ({
  jobs: data.pages.flatMap((p: any) => (p.items ?? []).map(mapJobCard)),
  recommendations: (data.pages[0]?.recommendations ?? []).map(mapJobCard),
});
function useJobListQuery(
  key: string[],
  fetchPage: (
    client: ReturnType<typeof useApi>,
    cursor?: string,
  ) => Promise<any>,
) {
  const client = useApi();
  return useSuspenseInfiniteQuery({
    queryKey: key,
    queryFn: ({ pageParam }: { pageParam?: string }) =>
      fetchPage(client, pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last: any) => last?.nextCursor ?? undefined,
    select: selectJobList,
  });
}

export function useJobFeed() {
  return useJobListQuery(jobKeys.feed(), listJobs);
}
export function useSavedJobs() {
  return useJobListQuery(jobKeys.saved(), listSavedJobs);
}
export function useAppliedJobs() {
  return useJobListQuery(jobKeys.applied(), listAppliedJobs);
}

export function useJob(id: string) {
  const client = useApi();
  return useSuspenseQuery({
    queryKey: jobKeys.detail(id),
    queryFn: () => getJob(client, id),
    select: mapJobDetail,
  });
}

export function useJobPreferences() {
  const client = useApi();
  return useSuspenseQuery({
    queryKey: jobKeys.preferences(),
    queryFn: () => getJobPreferences(client),
    select: (res: any) => ({
      preferencesSet: res.preferencesSet ?? false,
      preferences: res.preferences ?? null,
    }),
  });
}

export function useSaveJobPreferences() {
  const client = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: Record<string, unknown>) =>
      putJobPreferences(client, body),
    onSuccess: () => qc.invalidateQueries({ queryKey: jobKeys.all }),
  });
}

/** The viewer's résumé state (`GET /jobs/resume`). Non-suspense. */
export function useResume() {
  const client = useApi();
  return useQuery({
    queryKey: [...jobKeys.all, "resume"],
    queryFn: () => getJobResume(client),
    refetchInterval: (query) =>
      query.state.data?.uploaded &&
      ["pending", "processing"].includes(query.state.data.status)
        ? 5000
        : false,
  });
}

/** Attach an uploaded résumé (`PUT /jobs/resume { resumeMediaId }`). */
export function useSaveResume() {
  const client = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (resumeMediaId: string) => putJobResume(client, resumeMediaId),
    onSuccess: () => qc.invalidateQueries({ queryKey: jobKeys.all }),
  });
}

export function useJobActions(id: string) {
  const client = useApi();
  const qc = useQueryClient();
  const key = jobKeys.detail(id);
  const invalidateLists = () => {
    qc.invalidateQueries({ queryKey: jobKeys.feed() });
    qc.invalidateQueries({ queryKey: jobKeys.saved() });
    qc.invalidateQueries({ queryKey: jobKeys.applied() });
  };

  return {
    toggleSave: useMutation({
      mutationFn: () => saveJob(client, id),
      onMutate: async () => {
        await qc.cancelQueries({ queryKey: key });
        const prev = qc.getQueryData(key);
        qc.setQueryData(key, (old: any) =>
          old
            ? {
                ...old,
                viewer: { ...old.viewer, isSaved: !old.viewer?.isSaved },
              }
            : old,
        );
        return { prev };
      },
      onError: (_e: unknown, _v: unknown, ctx: any) =>
        ctx?.prev && qc.setQueryData(key, ctx.prev),
      onSettled: () => {
        qc.invalidateQueries({ queryKey: key });
        invalidateLists();
      },
    }),
    apply: useMutation({
      mutationFn: (coverLetter?: string) => applyToJob(client, id, coverLetter),
      onMutate: async () => {
        await qc.cancelQueries({ queryKey: key });
        const prev = qc.getQueryData(key);
        qc.setQueryData(key, (old: any) =>
          old ? { ...old, viewer: { ...old.viewer, hasApplied: true } } : old,
        );
        return { prev };
      },
      onError: (_e: unknown, _v: string | undefined, ctx: any) =>
        ctx?.prev && qc.setQueryData(key, ctx.prev),
      onSettled: () => {
        qc.invalidateQueries({ queryKey: key });
        invalidateLists();
      },
    }),
    hide: useMutation({
      mutationFn: () => hideJob(client, id),
      onSuccess: invalidateLists,
    }),
    report: useMutation({
      mutationFn: (reason: string) => reportJob(client, id, reason),
    }),
  };
}

export function useToggleSaveJob() {
  const client = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id }: { id: string }) => saveJob(client, id),
    onSuccess: (_res, { id }) => {
      qc.invalidateQueries({ queryKey: jobKeys.feed() });
      qc.invalidateQueries({ queryKey: jobKeys.saved() });
      qc.invalidateQueries({ queryKey: jobKeys.detail(id) });
    },
  });
}
