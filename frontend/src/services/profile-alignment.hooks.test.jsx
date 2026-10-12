import { act, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, expect, it, vi } from "vitest";
import { ApiProvider } from "@hatch/api/ApiProvider";
import { profileDates, deleteSkill } from "@hatch/api/profile";
import { useProfileMutations } from "@hatch/api/profile.hooks";
afterEach(() => vi.unstubAllGlobals());
it("rejects invalid and reversed dates while allowing month precision and current records", () => {
  expect(profileDates("2024-03", "", true)).toEqual({
    startDate: "2024-03-01T00:00:00.000Z",
    endDate: undefined,
    isCurrent: true,
  });
  expect(() => profileDates("2024-02-30", "", false)).toThrow(
    "valid calendar date",
  );
  expect(() => profileDates("2024-05-01", "2024-04-01", false)).toThrow(
    "End date",
  );
  expect(() => profileDates("not a date", "", false)).toThrow("YYYY-MM");
  expect(
    profileDates("2024-03", "invalid ignored end", true).endDate,
  ).toBeUndefined();
});
it("encodes skill names containing slashes in delete routes", async () => {
  const client = { del: vi.fn(async () => ({ success: true })) };
  await deleteSkill(client, "UI/UX Design");
  expect(client.del).toHaveBeenCalledWith(
    "/profiles/me/skills/UI%2FUX%20Design",
  );
});
it("sends cleared text and refreshes profile, feed, work and identity caches after saving", async () => {
  let body;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url, opts) => {
      body = JSON.parse(opts.body);
      return Response.json({});
    }),
  );
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  for (const key of [
    ["profile", "tester"],
    ["feed", "home"],
    ["works", "feed"],
    ["connections"],
    ["messages", "conversations"],
  ])
    client.setQueryData(key, {});
  const wrapper = ({ children }) => (
    <QueryClientProvider client={client}>
      <ApiProvider baseUrl="https://fixture.test" getToken={() => "token"}>
        {children}
      </ApiProvider>
    </QueryClientProvider>
  );
  const { result } = renderHook(() => useProfileMutations("tester"), {
    wrapper,
  });
  await act(async () => {
    await result.current.update.mutateAsync({
      headline: "",
      location: "",
      aboutMe: "",
      pronouns: "",
    });
  });
  expect(body).toEqual({
    headline: "",
    location: "",
    aboutMe: "",
    pronouns: "",
  });
  for (const key of [
    ["profile", "tester"],
    ["feed", "home"],
    ["works", "feed"],
    ["connections"],
    ["messages", "conversations"],
  ])
    expect(client.getQueryState(key).isInvalidated).toBe(true);
});
