import { EngagementService } from './engagement.service';

/**
 * Walks every page through a fake findMany that implements Prisma's cursor
 * semantics (start AT the cursor row, then skip, then take). The earlier code
 * returned the popped extra row as the cursor while the next page skipped the
 * cursor row, so one row per page boundary was never returned.
 */
function cursorFindMany<T>(rows: T[], keyOf: (row: T) => string, cursorKey: (cursor: object) => string) {
  return jest.fn(async (args: { take: number; skip?: number; cursor?: object }) => {
    let start = 0;
    if (args.cursor) {
      start = rows.findIndex((r) => keyOf(r) === cursorKey(args.cursor!));
      if (start === -1) return [];
    }
    start += args.skip ?? 0;
    return rows.slice(start, start + args.take);
  });
}

async function walk(fetch: (cursor?: string) => Promise<{ ids: string[]; nextCursor?: string }>) {
  const seen: string[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < 10; page++) {
    const res = await fetch(cursor);
    seen.push(...res.ids);
    if (!res.nextCursor) break;
    cursor = res.nextCursor;
  }
  return seen;
}

describe('EngagementService pagination (no row lost at page boundaries)', () => {
  const U = 'user-1';
  const P = 'post-1';
  let prisma: Record<string, Record<string, jest.Mock>>;
  let content: { getPost: jest.Mock };
  let service: EngagementService;

  beforeEach(() => {
    prisma = {};
    content = { getPost: jest.fn(async (_u: string, id: string) => ({ id })) };
    service = new EngagementService(prisma as never, {} as never, content as never);
  });

  it('returns all 45 comments exactly once across pages of 20', async () => {
    const comments = Array.from({ length: 45 }, (_, i) => ({ id: `c-${i}`, author: {} }));
    prisma.comment = { findMany: cursorFindMany(comments, (c) => c.id, (c) => (c as { id: string }).id) };
    jest.spyOn(service as never, 'requirePost' as never).mockResolvedValue({} as never);
    jest.spyOn(service as never, 'likedCommentIds' as never).mockResolvedValue(new Set() as never);
    jest.spyOn(service as never, 'mapComment' as never).mockImplementation(((c: { id: string }) => ({ id: c.id })) as never);

    const seen = await walk(async (cursor) => {
      const res = await service.listComments(U, P, { cursor } as never);
      return { ids: res.comments.map((c: { id: string }) => c.id), nextCursor: res.nextCursor };
    });
    expect(seen).toEqual(comments.map((c) => c.id));
  });

  it('returns all 41 saved posts exactly once across pages of 20', async () => {
    const saves = Array.from({ length: 41 }, (_, i) => ({ postId: `p-${i}` }));
    prisma.postSave = {
      findMany: cursorFindMany(
        saves,
        (s) => s.postId,
        (c) => (c as { postId_userId: { postId: string } }).postId_userId.postId,
      ),
    };

    const seen = await walk(async (cursor) => {
      const res = await service.listSaved(U, cursor);
      return { ids: res.posts.map((p: { id: string }) => p.id), nextCursor: res.nextCursor };
    });
    expect(seen).toEqual(saves.map((s) => s.postId));
  });
});
