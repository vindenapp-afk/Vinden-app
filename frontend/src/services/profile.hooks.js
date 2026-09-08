import {
  useSuspenseQuery,
  useSuspenseInfiniteQuery,
  useMutation,
  useQueryClient,
} from '@tanstack/react-query'
import { useApi } from '../state/ApiProvider.jsx'
import { mapFeedItemToCard } from './feed.js'
import { feedKeys } from './feed.hooks.js'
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
} from './profile.js'

export const profileKeys = {
  detail: (username) => ['profile', username],
  posts: (username) => ['profile', username, 'posts'],
  timeline: (username) => ['profile', username, 'timeline'],
}

/** `GET /profiles/:username` → { user, connectionState, vouchedSkills }. Suspense. */
export function useProfile(username) {
  const client = useApi()
  return useSuspenseQuery({
    queryKey: profileKeys.detail(username),
    queryFn: () => getProfile(client, username),
  })
}

/** The user's own posts, feed-shaped, pre-mapped to PostCard props. Suspense, infinite. */
export function useProfilePosts(username) {
  const client = useApi()
  return useSuspenseInfiniteQuery({
    queryKey: profileKeys.posts(username),
    queryFn: ({ pageParam }) => getProfilePosts(client, username, pageParam),
    initialPageParam: undefined,
    getNextPageParam: (last) => last?.nextCursor ?? undefined,
    select: (data) => ({
      cards: data.pages.flatMap((p) => (p.items ?? []).map(mapFeedItemToCard)),
      isEmpty: data.pages[0]?.isEmpty ?? data.pages.every((p) => (p.items ?? []).length === 0),
    }),
  })
}

/** Timeline / "Activities" tab. Suspense, infinite. */
export function useTimeline(username) {
  const client = useApi()
  return useSuspenseInfiniteQuery({
    queryKey: profileKeys.timeline(username),
    queryFn: ({ pageParam }) => getTimeline(client, username, pageParam),
    initialPageParam: undefined,
    getNextPageParam: (last) => last?.nextCursor ?? undefined,
    select: (data) => ({
      activities: data.pages.flatMap((p) => p.activities_log ?? p.activities ?? []),
    }),
  })
}

/**
 * Own-profile edits. `username` is the current user's — mutations invalidate
 * that profile (and the feed, since posts carry author fields).
 */
export function useProfileMutations(username) {
  const client = useApi()
  const qc = useQueryClient()
  const onSuccess = () => {
    qc.invalidateQueries({ queryKey: profileKeys.detail(username) })
    qc.invalidateQueries({ queryKey: feedKeys.all })
  }

  return {
    update: useMutation({ mutationFn: (body) => updateProfile(client, body), onSuccess }),
    addExperience: useMutation({ mutationFn: (body) => addExperience(client, body), onSuccess }),
    deleteExperience: useMutation({ mutationFn: (id) => deleteExperience(client, id), onSuccess }),
    addEducation: useMutation({ mutationFn: (body) => addEducation(client, body), onSuccess }),
    deleteEducation: useMutation({ mutationFn: (id) => deleteEducation(client, id), onSuccess }),
    addSkill: useMutation({ mutationFn: (skill) => addSkill(client, skill), onSuccess }),
    deleteSkill: useMutation({ mutationFn: (skill) => deleteSkill(client, skill), onSuccess }),
    addSocialLink: useMutation({
      mutationFn: ({ platform, url }) => addSocialLink(client, platform, url),
      onSuccess,
    }),
    deleteSocialLink: useMutation({
      mutationFn: (platform) => deleteSocialLink(client, platform),
      onSuccess,
    }),
  }
}
