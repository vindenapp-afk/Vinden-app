import { act, renderHook, waitFor } from "@testing-library/react";
import { Suspense } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, expect, it, vi } from "vitest";
import { ApiProvider } from "@hatch/api/ApiProvider";
import { useCommunityFeed } from "@hatch/api/communities.hooks";
import { useToggleMembership } from "@hatch/api/communities.hooks";
import { useWorkFeed } from "@hatch/api/works.hooks";
import { useCreatePost } from "@hatch/api/content.hooks";
afterEach(() => vi.unstubAllGlobals());
it("refreshes a loaded community feed after publishing there", async () => {
  const items = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url, options) => {
      if (options.method === "POST")
        items.push({
          id: "new-post",
          postType: "text",
          contentText: JSON.parse(options.body).contentText,
        });
      return new Response(
        JSON.stringify(
          options.method === "POST"
            ? { id: "new-post" }
            : { items, isEmpty: !items.length },
        ),
        { status: 200 },
      );
    }),
  );
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const wrapper = ({ children }) => (
    <QueryClientProvider client={client}>
      <ApiProvider
        baseUrl="https://fixture.test"
        getToken={() => "fixture-token"}
      >
        <Suspense fallback={null}>{children}</Suspense>
      </ApiProvider>
    </QueryClientProvider>
  );
  const hook = renderHook(
    () => ({ feed: useCommunityFeed("community"), create: useCreatePost() }),
    { wrapper },
  );
  await waitFor(() =>
    expect(hook.result.current?.feed.data.cards).toHaveLength(0),
  );
  await act(async () => {
    await hook.result.current.create.mutateAsync({
      contentText: "Hello community",
      communityId: "community",
    });
  });
  await waitFor(() =>
    expect(hook.result.current.feed.data.cards[0].text).toBe("Hello community"),
  );
  expect(
    fetch.mock.calls.filter(([url]) =>
      url.includes("/communities/community/feed"),
    ),
  ).toHaveLength(2);
  hook.unmount();
  client.clear();
});

it("refreshes the community work feed after joining a community", async () => {
  let joined = false;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url, options) => {
      if (options.method === "POST") joined = true;
      return new Response(
        JSON.stringify(
          options.method === "POST"
            ? { status: "joined" }
            : {
                items: joined
                  ? [
                      {
                        id: "work",
                        author: { firstName: "Creator" },
                        title: "Shared work",
                      },
                    ]
                  : [],
                isEmpty: !joined,
              },
        ),
        { status: 200 },
      );
    }),
  );
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const wrapper = ({ children }) => (
    <QueryClientProvider client={client}>
      <ApiProvider
        baseUrl="https://fixture.test"
        getToken={() => "fixture-token"}
      >
        <Suspense fallback={null}>{children}</Suspense>
      </ApiProvider>
    </QueryClientProvider>
  );
  const hook = renderHook(
    () => ({
      feed: useWorkFeed({ scope: "communities" }),
      join: useToggleMembership(),
    }),
    { wrapper },
  );
  await waitFor(() =>
    expect(hook.result.current?.feed.data.works).toHaveLength(0),
  );
  await act(async () => {
    await hook.result.current.join.mutateAsync({
      id: "community",
      joined: false,
    });
  });
  await waitFor(() =>
    expect(hook.result.current.feed.data.works).toHaveLength(1),
  );
  expect(
    fetch.mock.calls.filter(([url]) => url.includes("/works/feed")),
  ).toHaveLength(2);
  hook.unmount();
  client.clear();
});
