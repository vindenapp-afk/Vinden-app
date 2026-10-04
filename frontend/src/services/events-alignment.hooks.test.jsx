import { act, renderHook, waitFor } from "@testing-library/react";
import { Suspense } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, expect, it, vi } from "vitest";
import { ApiProvider } from "@hatch/api/ApiProvider";
import {
  useEvent,
  useEventAttendees,
  useEventActions,
  useCommunityEvents,
  useEventSections,
  useUpdateEvent,
} from "@hatch/api/events.hooks";
import { mapEventDetail, fmtDate, fmtTime } from "@hatch/api/events";
afterEach(() => vi.unstubAllGlobals());
it('formats event details in the event timezone', () => {
  const startAt='2027-10-29T23:30:00Z';
  const mapped=mapEventDetail({...base,startAt,endAt:'2027-10-30T00:30:00Z',timezone:'Asia/Kolkata'});
  expect(mapped.dateLabel).toBe(fmtDate(startAt,'Asia/Kolkata'));
  expect(mapped.posterTimeBadge).toBe(fmtTime(startAt,'Asia/Kolkata'));
  expect(mapped.dateLabel).not.toBe(fmtDate(startAt,'UTC'));
});
const base = {
  eventId: "event",
  title: "Workshop",
  startAt: "2027-10-29T13:00:00Z",
  endAt: "2027-10-29T14:00:00Z",
  attendeeCount: 24,
  capacity: 40,
};
function setup(fetcher) {
  vi.stubGlobal("fetch", vi.fn(fetcher));
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const wrapper = ({ children }) => (
    <QueryClientProvider client={client}>
      <ApiProvider baseUrl="https://fixture.test" getToken={() => "token"}>
        <Suspense fallback={null}>{children}</Suspense>
      </ApiProvider>
    </QueryClientProvider>
  );
  return { client, wrapper };
}
it("preserves event artwork, speaker fields and attendee previews for detail and editing", () => {
  const mapped = mapEventDetail({
    ...base,
    posterUrl: "https://fixture.test/poster.png",
    posterMediaId: "poster",
    speakers: [{ name: "Speaker", company: "Studio", designation: "Designer" }],
    attendeePreview: [{ id: "person", firstName: "Sophia" }],
  });
  expect(mapped.posterUrl).toBe("https://fixture.test/poster.png");
  expect(mapped.posterMediaId).toBe("poster");
  expect(mapped.speakers[0]).toMatchObject({
    company: "Studio",
    designation: "Designer",
  });
  expect(mapped.attendeePreview[0].id).toBe("person");
});
it("rolls back a failed RSVP and refreshes attendees after a successful retry", async () => {
  let fail = true,
    attending = false;
  const { client, wrapper } = setup(async (url, opts) => {
    if (url.endsWith("/rsvp")) {
      if (fail) {
        fail = false;
        return new Response(JSON.stringify({ message: "Full" }), {
          status: 409,
        });
      }
      attending = true;
    }
    return new Response(
      JSON.stringify(
        url.endsWith("/attendees")
          ? { attendees: attending ? [{ id: "viewer" }] : [] }
          : {
              ...base,
              isAttending: attending,
              attendeeCount: attending ? 25 : 24,
            },
      ),
      { status: 200 },
    );
  });
  const hook = renderHook(
    () => ({
      detail: useEvent("event"),
      people: useEventAttendees("event"),
      actions: useEventActions("event"),
    }),
    { wrapper },
  );
  await waitFor(() =>
    expect(hook.result.current?.detail.data.attendeeCount).toBe(24),
  );
  await act(async () => {
    await expect(
      hook.result.current.actions.rsvp.mutateAsync(),
    ).rejects.toThrow("Full");
  });
  await waitFor(() =>
    expect(hook.result.current.detail.data.isAttending).toBe(false),
  );
  expect(hook.result.current.detail.data.attendeeCount).toBe(24);
  await act(async () => {
    await hook.result.current.actions.rsvp.mutateAsync();
  });
  await waitFor(() =>
    expect(hook.result.current.people.data.attendees).toHaveLength(1),
  );
  expect(hook.result.current.detail.data.attendeeCount).toBe(25);
  hook.unmount();
  client.clear();
});
it("refreshes community cards and discovery sections after editing an event", async () => {
  let title = base.title;
  const { client, wrapper } = setup(async (url, opts) => {
    if (opts.method === "PATCH") title = JSON.parse(opts.body).title;
    const event = { ...base, title };
    return new Response(
      JSON.stringify(
        opts.method === "PATCH"
          ? {}
          : url.includes("/sections")
            ? { sections: [{ eventType: "workshop", items: [event] }] }
            : url.includes("?")
              ? { items: [event] }
              : event,
      ),
      { status: 200 },
    );
  });
  const hook = renderHook(
    () => ({
      community: useCommunityEvents("community"),
      sections: useEventSections(),
      update: useUpdateEvent("event"),
    }),
    { wrapper },
  );
  await waitFor(() =>
    expect(hook.result.current?.community.data.events[0].title).toBe(
      "Workshop",
    ),
  );
  await act(async () => {
    await hook.result.current.update.mutateAsync({ title: "Updated workshop" });
  });
  await waitFor(() =>
    expect(hook.result.current.community.data.events[0].title).toBe(
      "Updated workshop",
    ),
  );
  expect(hook.result.current.sections.data[0].items[0].title).toBe(
    "Updated workshop",
  );
  hook.unmount();
  client.clear();
});
