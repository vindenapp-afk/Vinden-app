import {
  useSuspenseQuery,
  useSuspenseInfiniteQuery,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query";
import { useApi } from "./ApiProvider";
import { mapFeedItemToCard } from "./feed";
import { feedKeys } from "./feed.hooks";
import {
  getProfile,
  getProfilePosts,
  getTimeline,
  updateProfile,
  addExperience,
  deleteExperience,
  addEducation,
  deleteEducation,
  addSkill,
  deleteSkill,
  addSocialLink,
  deleteSocialLink,
} from "./profile";

// Ported from frontend/src/services/profile.hooks.js.
export const profileKeys = {
  detail: (username: string) => ["profile", username],
  posts: (username: string) => ["profile", username, "posts"],
  timeline: (username: string) => ["profile", username, "timeline"],
};

export function useProfile(username: string) {
  const client = useApi();
  return useSuspenseQuery({
    queryKey: profileKeys.detail(username),
    queryFn: () => getProfile(client, username),
  });
}

export function useProfilePosts(username: string) {
  const client = useApi();
  return useSuspenseInfiniteQuery({
    queryKey: profileKeys.posts(username),
    queryFn: ({ pageParam }: { pageParam?: string }) =>
      getProfilePosts(client, username, pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last: any) => last?.nextCursor ?? undefined,
    select: (data) => ({
      cards: data.pages.flatMap((p: any) =>
        (p.items ?? []).map(mapFeedItemToCard),
      ),
      isEmpty:
        data.pages[0]?.isEmpty ??
        data.pages.every((p: any) => (p.items ?? []).length === 0),
    }),
  });
}

export function useTimeline(username: string) {
  const client = useApi();
  return useSuspenseInfiniteQuery({
    queryKey: profileKeys.timeline(username),
    queryFn: ({ pageParam }: { pageParam?: string }) =>
      getTimeline(client, username, pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last: any) => last?.nextCursor ?? undefined,
    select: (data) => ({
      activities: data.pages.flatMap(
        (p: any) => p.activities_log ?? p.activities ?? [],
      ),
    }),
  });
}

export function useProfileMutations(username?: string) {
  const client = useApi();
  const qc = useQueryClient();
  const onSuccess = () => {
    if (username)
      qc.invalidateQueries({ queryKey: profileKeys.detail(username) });
    qc.invalidateQueries({ queryKey: feedKeys.all });
    qc.invalidateQueries({ queryKey: ["works"] });
    qc.invalidateQueries({ queryKey: ["connections"] });
    qc.invalidateQueries({ queryKey: ["messages", "conversations"] });
  };

  return {
    update: useMutation({
      mutationFn: (body: Record<string, unknown>) =>
        updateProfile(client, body),
      onSuccess,
    }),
    addExperience: useMutation({
      mutationFn: (body: Record<string, unknown>) =>
        addExperience(client, body),
      onSuccess,
    }),
    deleteExperience: useMutation({
      mutationFn: (id: string) => deleteExperience(client, id),
      onSuccess,
    }),
    addEducation: useMutation({
      mutationFn: (body: Record<string, unknown>) => addEducation(client, body),
      onSuccess,
    }),
    deleteEducation: useMutation({
      mutationFn: (id: string) => deleteEducation(client, id),
      onSuccess,
    }),
    addSkill: useMutation({
      mutationFn: (skill: string) => addSkill(client, skill),
      onSuccess,
    }),
    deleteSkill: useMutation({
      mutationFn: (skill: string) => deleteSkill(client, skill),
      onSuccess,
    }),
    addSocialLink: useMutation({
      mutationFn: ({ platform, url }: { platform: string; url: string }) =>
        addSocialLink(client, platform, url),
      onSuccess,
    }),
    deleteSocialLink: useMutation({
      mutationFn: (platform: string) => deleteSocialLink(client, platform),
      onSuccess,
    }),
  };
}
