import {
  useSuspenseInfiniteQuery,
  useSuspenseQuery,
  useMutation,
  useQueryClient,
} from '@tanstack/react-query'
import { useApi } from '../state/ApiProvider.jsx'
import {
  listEvents,
  eventSections,
  getEventDetail,
  listAttendees,
  rsvpEvent,
  unrsvpEvent,
  toggleSaveEvent,
  createEvent,
  updateEvent,
  publishEvent,
  cancelEvent,
  reportEvent,
  mapEventCard,
  mapEventDetail,
} from './events.js'

export const eventKeys = {
  all: ['events'],
  list: (params) => ['events', 'list', params],
  sections: () => ['events', 'sections'],
  detail: (id) => ['events', 'detail', id],
  attendees: (id) => ['events', id, 'attendees'],
  community: (communityId) => ['events', 'community', communityId],
}

/**
 * Discover / My Events list. `params: { scope, chip, category, eventType,
 * priceType, communityId }`. Suspense, infinite. Cards + optional
 * recommendations are pre-mapped to the EventCard prop shape.
 */
export function useEventList(params = {}) {
  const client = useApi()
  const key = { scope: params.scope ?? 'discover', chip: params.chip ?? 'all', ...params }
  return useSuspenseInfiniteQuery({
    queryKey: eventKeys.list(key),
    queryFn: ({ pageParam }) => listEvents(client, { ...key, cursor: pageParam }),
    initialPageParam: undefined,
    getNextPageParam: (last) => last?.nextCursor ?? undefined,
    select: (data) => ({
      events: data.pages.flatMap((p) => (p.items ?? []).map(mapEventCard)),
      recommendations: (data.pages[0]?.recommendations ?? []).map(mapEventCard),
    }),
  })
}

/** Events scoped to one community (community detail → Events tab). Suspense, infinite. */
export function useCommunityEvents(communityId) {
  const client = useApi()
  return useSuspenseInfiniteQuery({
    queryKey: eventKeys.community(communityId),
    queryFn: ({ pageParam }) =>
      listEvents(client, { scope: 'discover', chip: 'all', communityId, cursor: pageParam }),
    initialPageParam: undefined,
    getNextPageParam: (last) => last?.nextCursor ?? undefined,
    select: (data) => ({ events: data.pages.flatMap((p) => (p.items ?? []).map(mapEventCard)) }),
  })
}

/** Discover rails grouped by event type. Suspense. */
export function useEventSections() {
  const client = useApi()
  return useSuspenseQuery({
    queryKey: eventKeys.sections(),
    queryFn: () => eventSections(client),
    select: (res) => (res.sections ?? []).map((s) => ({
      ...s,
      items: (s.items ?? []).map(mapEventCard),
    })),
  })
}

/** One event's full detail. Suspense. */
export function useEvent(id) {
  const client = useApi()
  return useSuspenseQuery({
    queryKey: eventKeys.detail(id),
    queryFn: () => getEventDetail(client, id),
    select: mapEventDetail,
  })
}

/** Attendee list. Suspense, infinite. */
export function useEventAttendees(id) {
  const client = useApi()
  return useSuspenseInfiniteQuery({
    queryKey: eventKeys.attendees(id),
    queryFn: ({ pageParam }) => listAttendees(client, id, pageParam),
    initialPageParam: undefined,
    getNextPageParam: (last) => last?.nextCursor ?? undefined,
    select: (data) => ({ attendees: data.pages.flatMap((p) => p.attendees ?? []) }),
  })
}

/**
 * RSVP / withdraw / save for one event, with an optimistic patch of that
 * event's detail cache and invalidation of every event list on settle.
 */
export function useEventActions(id) {
  const client = useApi()
  const qc = useQueryClient()
  const key = eventKeys.detail(id)

  const invalidateLists = () => {
    qc.invalidateQueries({ queryKey: ['events', 'list'] })
    qc.invalidateQueries({ queryKey: ['events', 'community'] })
    qc.invalidateQueries({ queryKey: eventKeys.sections() })
  }

  // Optimistic attendee-count patch, shared by rsvp + withdraw.
  const attendPatch = (attend) => ({
    onMutate: async () => {
      await qc.cancelQueries({ queryKey: key })
      const prev = qc.getQueryData(key)
      qc.setQueryData(key, (old) =>
        old
          ? {
              ...old,
              isAttending: attend,
              attendeeCount: Math.max(0, (old.attendeeCount ?? 0) + (attend ? 1 : -1)),
            }
          : old,
      )
      return { prev }
    },
    onError: (_e, _v, ctx) => ctx?.prev && qc.setQueryData(key, ctx.prev),
    onSettled: () => {
      qc.invalidateQueries({ queryKey: key })
      invalidateLists()
    },
  })

  return {
    rsvp: useMutation({ mutationFn: () => rsvpEvent(client, id), ...attendPatch(true) }),
    withdraw: useMutation({ mutationFn: () => unrsvpEvent(client, id), ...attendPatch(false) }),
    toggleSave: useMutation({
      mutationFn: () => toggleSaveEvent(client, id),
      onMutate: async () => {
        await qc.cancelQueries({ queryKey: key })
        const prev = qc.getQueryData(key)
        qc.setQueryData(key, (old) => (old ? { ...old, isSaved: !old.isSaved } : old))
        return { prev }
      },
      onError: (_e, _v, ctx) => ctx?.prev && qc.setQueryData(key, ctx.prev),
      onSettled: () => {
        qc.invalidateQueries({ queryKey: key })
        invalidateLists()
      },
    }),
    cancel: useMutation({
      mutationFn: () => cancelEvent(client, id),
      onSuccess: () => {
        qc.invalidateQueries({ queryKey: key })
        invalidateLists()
      },
    }),
    report: useMutation({
      mutationFn: ({ reason, detail }) => reportEvent(client, id, reason, detail),
    }),
  }
}

/** Create an event. Returns `{ eventId }`. */
export function useCreateEvent() {
  const client = useApi()
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (body) => createEvent(client, body),
    onSuccess: () => qc.invalidateQueries({ queryKey: eventKeys.all }),
  })
}

/** Edit an event. */
export function useUpdateEvent(id) {
  const client = useApi()
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (body) => updateEvent(client, id, body),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: eventKeys.detail(id) })
      qc.invalidateQueries({ queryKey: ['events', 'list'] })
    },
  })
}

/** Publish a draft event. */
export function usePublishEvent(id) {
  const client = useApi()
  const qc = useQueryClient()
  return useMutation({
    mutationFn: () => publishEvent(client, id),
    onSuccess: () => qc.invalidateQueries({ queryKey: eventKeys.all }),
  })
}
