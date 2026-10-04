import {
  useSuspenseInfiniteQuery,
  useSuspenseQuery,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query";
import { useApi } from "./ApiProvider";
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
} from "./events";

export const eventKeys = {
  all: ["events"],
  list: (params: unknown) => ["events", "list", params],
  sections: () => ["events", "sections"],
  detail: (id: string) => ["events", "detail", id],
  attendees: (id: string) => ["events", id, "attendees"],
  community: (communityId: string) => ["events", "community", communityId],
};

/**
 * Discover / My Events list. `params: { scope, chip, category, eventType,
 * priceType, communityId }`. Suspense, infinite. Cards + optional
 * recommendations are pre-mapped to the EventCard prop shape.
 */
const selectEventList = (data: any) => ({
  events: data.pages.flatMap((p: any) => (p.items ?? []).map(mapEventCard)),
  recommendations: (data.pages[0]?.recommendations ?? []).map(mapEventCard),
});
export function useEventList(
  params: {
    scope?: string;
    chip?: string;
    category?: string;
    eventType?: string;
    priceType?: string;
    communityId?: string;
  } = {},
) {
  const client = useApi();
  const key = {
    scope: params.scope ?? "discover",
    chip: params.chip ?? "all",
    ...params,
  };
  return useSuspenseInfiniteQuery({
    queryKey: eventKeys.list(key),
    queryFn: ({ pageParam }: { pageParam?: string }) =>
      listEvents(client, { ...key, cursor: pageParam }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last: any) => last?.nextCursor ?? undefined,
    select: selectEventList,
  });
}

/** Events scoped to one community (community detail → Events tab). Suspense, infinite. */
export function useCommunityEvents(communityId: string) {
  const client = useApi();
  return useSuspenseInfiniteQuery({
    queryKey: eventKeys.community(communityId),
    queryFn: ({ pageParam }: { pageParam?: string }) =>
      listEvents(client, {
        scope: "discover",
        chip: "all",
        communityId,
        cursor: pageParam,
      }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last: any) => last?.nextCursor ?? undefined,
    select: (data) => ({
      events: data.pages.flatMap((p: any) => (p.items ?? []).map(mapEventCard)),
    }),
  });
}

/** Discover rails grouped by event type. Suspense. */
export function useEventSections() {
  const client = useApi();
  return useSuspenseQuery({
    queryKey: eventKeys.sections(),
    queryFn: () => eventSections(client),
    select: (res: any) =>
      (res.sections ?? []).map((s: any) => ({
        ...s,
        items: (s.items ?? []).map(mapEventCard),
      })),
  });
}

/** One event's full detail. Suspense. */
export function useEvent(id: string) {
  const client = useApi();
  return useSuspenseQuery({
    queryKey: eventKeys.detail(id),
    queryFn: () => getEventDetail(client, id),
    select: mapEventDetail,
  });
}

/** Attendee list. Suspense, infinite. */
export function useEventAttendees(id: string) {
  const client = useApi();
  return useSuspenseInfiniteQuery({
    queryKey: eventKeys.attendees(id),
    queryFn: ({ pageParam }: { pageParam?: string }) =>
      listAttendees(client, id, pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last: any) => last?.nextCursor ?? undefined,
    select: (data) => ({
      attendees: data.pages.flatMap((p: any) => p.attendees ?? []),
    }),
  });
}

/**
 * RSVP / withdraw / save for one event, with an optimistic patch of that
 * event's detail cache and invalidation of every event list on settle.
 */
export function useEventActions(id: string) {
  const client = useApi();
  const qc = useQueryClient();
  const key = eventKeys.detail(id);

  const invalidateLists = () => {
    qc.invalidateQueries({ queryKey: ["events", "list"] });
    qc.invalidateQueries({ queryKey: ["events", "community"] });
    qc.invalidateQueries({ queryKey: eventKeys.sections() });
  };

  const attendPatch = (attend: boolean) => ({
    onMutate: async () => {
      await qc.cancelQueries({ queryKey: key });
      const prev = qc.getQueryData<any>(key);
      qc.setQueryData(key, (old: any) =>
        old
          ? {
              ...old,
              isAttending: attend,
              attendeeCount: Math.max(
                0,
                (old.attendeeCount ?? 0) + (attend ? 1 : -1),
              ),
            }
          : old,
      );
      return { prev };
    },
    onError: (_e: unknown, _v: unknown, ctx: any) =>
      ctx?.prev && qc.setQueryData(key, ctx.prev),
    onSettled: () => {
      qc.invalidateQueries({ queryKey: key });
      qc.invalidateQueries({ queryKey: eventKeys.attendees(id) });
      invalidateLists();
    },
  });

  return {
    rsvp: useMutation({
      mutationFn: () => rsvpEvent(client, id),
      ...attendPatch(true),
    }),
    withdraw: useMutation({
      mutationFn: () => unrsvpEvent(client, id),
      ...attendPatch(false),
    }),
    toggleSave: useMutation({
      mutationFn: () => toggleSaveEvent(client, id),
      onMutate: async () => {
        await qc.cancelQueries({ queryKey: key });
        const prev = qc.getQueryData<any>(key);
        qc.setQueryData(key, (old: any) =>
          old ? { ...old, isSaved: !old.isSaved } : old,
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
    cancel: useMutation({
      mutationFn: () => cancelEvent(client, id),
      onSuccess: () => {
        qc.invalidateQueries({ queryKey: key });
        invalidateLists();
      },
    }),
    report: useMutation({
      mutationFn: ({ reason, detail }: { reason: string; detail?: string }) =>
        reportEvent(client, id, reason, detail),
    }),
  };
}

/** Create an event. Returns `{ eventId }`. */
export function useCreateEvent() {
  const client = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: Record<string, unknown>) => createEvent(client, body),
    onSuccess: () => qc.invalidateQueries({ queryKey: eventKeys.all }),
  });
}

/** Edit an event. */
export function useUpdateEvent(id: string) {
  const client = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: Record<string, unknown>) =>
      updateEvent(client, id, body),
    onSuccess: () => qc.invalidateQueries({ queryKey: eventKeys.all }),
  });
}

/** Publish a draft event. */
export function usePublishEvent(id: string) {
  const client = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => publishEvent(client, id),
    onSuccess: () => qc.invalidateQueries({ queryKey: eventKeys.all }),
  });
}
