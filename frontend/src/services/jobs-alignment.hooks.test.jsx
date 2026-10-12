import { act, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, expect, it, vi } from "vitest";
import { ApiProvider } from "@hatch/api/ApiProvider";
import { mapJobCard, isResumeRequired } from "@hatch/api/jobs";
import {
  useJobActions,
  jobKeys,
  useSaveJobPreferences,
} from "@hatch/api/jobs.hooks";
afterEach(() => vi.unstubAllGlobals());
function setup(fetcher) {
  vi.stubGlobal("fetch", vi.fn(fetcher));
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const wrapper = ({ children }) => (
    <QueryClientProvider client={client}>
      <ApiProvider baseUrl="https://fixture.test" getToken={() => "token"}>
        {children}
      </ApiProvider>
    </QueryClientProvider>
  );
  return { client, wrapper };
}
it("save and apply update viewer flags consumed by the renderer and roll back failed requests", async () => {
  let finish;
  const { client, wrapper } = setup(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const raw = {
    jobId: "job",
    roleTitle: "Designer",
    viewer: { isSaved: false, hasApplied: false },
  };
  client.setQueryData(jobKeys.detail("job"), raw);
  const { result } = renderHook(() => useJobActions("job"), { wrapper });
  for (const [action, flag] of [
    ["toggleSave", "isSaved"],
    ["apply", "hasApplied"],
  ]) {
    let pending;
    await act(async () => {
      pending = result.current[action].mutateAsync().catch((e) => e);
    });
    expect(mapJobCard(client.getQueryData(jobKeys.detail("job")))[flag]).toBe(
      true,
    );
    await act(async () => {
      finish(Response.json({ message: "resume_required" }, { status: 422 }));
      await pending;
    });
    expect(client.getQueryData(jobKeys.detail("job"))).toEqual(raw);
  }
});
it("preserves markets and explicit cleared arrays when saving preferences and invalidates jobs", async () => {
  let sent;
  const { client, wrapper } = setup(async (_url, opts) => {
    sent = JSON.parse(opts.body);
    return Response.json({});
  });
  client.setQueryData(jobKeys.feed(), { pages: [] });
  const { result } = renderHook(() => useSaveJobPreferences(), { wrapper });
  const prefs = {
    role: "Designer",
    workModes: ["remote"],
    jobTypes: ["full_time"],
    markets: ["Education"],
    skills: [],
  };
  await act(async () => {
    await result.current.mutateAsync(prefs);
  });
  expect(sent).toEqual(prefs);
  expect(client.getQueryState(jobKeys.feed()).isInvalidated).toBe(true);
});
it("shows actual hiring signals and recognises the backend resume gate", () => {
  expect(mapJobCard({ jobId: "1", signals: {} }).statusLabel).toBe(
    "Accepting applications",
  );
  expect(
    mapJobCard({ jobId: "1", signals: { screeningStarted: true } }).statusColor,
  ).toBe("purple");
  expect(
    isResumeRequired({ message: "resume_required", body: { statusCode: 422 } }),
  ).toBe(true);
  expect(isResumeRequired({ message: "Network error" })).toBe(false);
});
