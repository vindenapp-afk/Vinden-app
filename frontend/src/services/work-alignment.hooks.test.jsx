import { act, renderHook, waitFor } from "@testing-library/react";
import { Suspense } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, expect, it, vi } from "vitest";
import { ApiProvider } from "@hatch/api/ApiProvider";
import { mapWorkCard, mapWorkDetail } from "@hatch/api/works";
import {
  useWork,
  useWorkActions,
  useWorkLibrary,
} from "@hatch/api/works.hooks";
import { useUpdatePortfolio } from "@hatch/api/content.hooks";
import { useMediaUpload } from '@hatch/api/media.hooks';
afterEach(() => vi.unstubAllGlobals());
it('keeps a completed upload URL available to work covers and media blocks', async()=>{
  const {wrapper,client}=setup(async(url)=>Response.json(url.endsWith('/presign') ? {mediaId:'media',uploadUrl:'https://storage.test/upload'} : url.endsWith('/complete') ? {cdnUrl:'https://cdn.test/image.png'} : {}));
  const {result}=renderHook(()=>useMediaUpload(),{wrapper});
  await act(async()=>{await result.current.mutateAsync({file:new Blob(['image'],{type:'image/png'}),kind:'post_media'})});
  expect(client.getQueryData(['media','url','media'])).toBe('https://cdn.test/image.png');
});
const base = {
  id: "work",
  title: "Accessible design",
  postType: "work",
  skills: ["research"],
  blocks: [],
  author: { id: "author", username: "author" },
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
it("keeps media-only blocks, dividers, ordering and editing metadata", () => {
  const raw = {
    ...base,
    coverMediaId: "cover",
    contributorUserIds: ["person"],
    blocks: [
      {
        id: "image",
        ordinal: 0,
        blockType: "image",
        mediaId: "media",
        meta: { alt: "Design" },
      },
      { id: "divider", ordinal: 1, blockType: "divider" },
      {
        id: "heading",
        ordinal: 2,
        blockType: "heading",
        contentText: "Results",
      },
    ],
  };
  const vm = mapWorkDetail(raw);
  expect(vm.blocks.map((b) => b.kind)).toEqual(["image", "divider", "heading"]);
  expect(vm.blocks[0]).toMatchObject({
    mediaId: "media",
    meta: { alt: "Design" },
  });
  expect(vm.raw).toBe(raw);
});
it("uses the verified-only feed embed and respects an explicit negative result", () => {
  expect(
    mapWorkCard({ ...base, workMeta: { verification: null } }).workVerified,
  ).toBe(false);
  expect(
    mapWorkCard({
      ...base,
      workMeta: { verification: { confidence: 80, workScore: 87 } },
    }).workVerified,
  ).toBe(true);
  expect(
    mapWorkCard({ ...base, workMeta: { verification: { verified: false } } })
      .workVerified,
  ).toBe(false);
});
it("rolls back a failed save and refreshes the saved-work library on success", async () => {
  let saved = false,
    fail = true;
  const { wrapper } = setup(async (url, opts) => {
    if (url.endsWith("/save")) {
      if (fail) {
        fail = false;
        return new Response(JSON.stringify({ message: "Failed" }), {
          status: 500,
        });
      }
      saved = !saved;
      return Response.json({ saved });
    }
    if (url.includes("/posts/saved"))
      return Response.json({ posts: saved ? [base] : [] });
    return Response.json({ ...base, isSaved: saved });
  });
  const { result } = renderHook(
    () => ({
      work: useWork("work"),
      library: useWorkLibrary("saved", "viewer"),
      actions: useWorkActions("work"),
    }),
    { wrapper },
  );
  await waitFor(() => expect(result.current.work.data.isSaved).toBe(false));
  await act(async () => {
    await result.current.actions.toggleSave.mutateAsync().catch(() => {});
  });
  await waitFor(() => expect(result.current.work.data.isSaved).toBe(false));
  expect(result.current.library.data.works).toHaveLength(0);
  await act(async () => {
    await result.current.actions.toggleSave.mutateAsync();
  });
  await waitFor(() =>
    expect(result.current.library.data.works).toHaveLength(1),
  );
  expect(result.current.work.data.isSaved).toBe(true);
});
it("sends the vouch note and restores the count after a rejected vouch", async () => {
  const { wrapper } = setup(async (url, opts) =>
    url.endsWith("/vouches")
      ? new Response(JSON.stringify({ message: "Limit" }), { status: 429 })
      : Response.json({ ...base, vouchCount: 12 }),
  );
  const { result } = renderHook(
    () => ({ work: useWork("work"), actions: useWorkActions("work") }),
    { wrapper },
  );
  await waitFor(() => expect(result.current.work.data.vouchCount).toBe(12));
  await act(async () => {
    await result.current.actions.vouch
      .mutateAsync({ skill: "research", note: "Strong evidence" })
      .catch(() => {});
  });
  await waitFor(() => expect(result.current.work.data.vouchCount).toBe(12));
  const call = fetch.mock.calls.find(([url]) => url.endsWith("/vouches"));
  expect(JSON.parse(call[1].body)).toEqual({
    skill: "research",
    note: "Strong evidence",
  });
});
it("invalidates work libraries and detail when an owner edits a portfolio", async () => {
  const { wrapper, client } = setup(async () => Response.json(base));
  const invalidate = vi.spyOn(client, "invalidateQueries");
  const { result } = renderHook(() => useUpdatePortfolio("work"), { wrapper });
  await act(async () => {
    await result.current.mutateAsync({ title: "Updated", blocks: [] });
  });
  expect(fetch.mock.calls[0][1].method).toBe("PATCH");
  expect(invalidate).toHaveBeenCalledWith({ queryKey: ["works"] });
});
