import { BadRequestException } from '@nestjs/common';
import { SearchService } from './search.service';

const V = '00000000-0000-0000-0000-000000000001';
const cursor = (offset: number) => Buffer.from(String(offset)).toString('base64url');
const page = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `r-${i}` }));

describe('SearchService', () => {
  let prisma: {
    $queryRaw: jest.Mock;
    userRecentSearch: { upsert: jest.Mock; findMany: jest.Mock; deleteMany: jest.Mock };
  };
  let service: SearchService;

  beforeEach(() => {
    prisma = {
      $queryRaw: jest.fn().mockResolvedValue([]),
      userRecentSearch: {
        upsert: jest.fn().mockResolvedValue({}),
        findMany: jest.fn().mockResolvedValue([]),
        deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
    };
    service = new SearchService(prisma as never);
  });

  it('type=all runs the four buckets and returns them side by side', async () => {
    const res = await service.search(V, { q: 'grace', type: 'all' } as never);
    expect(Object.keys(res)).toEqual(['type', 'posts', 'people', 'communities', 'events']);
    expect(prisma.$queryRaw).toHaveBeenCalledTimes(4);
  });

  it('a full page carries a cursor to the next offset; a short page ends the list', async () => {
    prisma.$queryRaw.mockResolvedValueOnce(page(20));
    const full = await service.search(V, { q: 'grace', type: 'people' } as never);
    expect(full).toEqual({ type: 'people', results: page(20), nextCursor: cursor(20) });

    prisma.$queryRaw.mockResolvedValueOnce(page(7));
    const last = await service.search(V, { q: 'grace', type: 'people', cursor: cursor(20) } as never);
    expect((last as { nextCursor?: string }).nextCursor).toBeUndefined();
  });

  it('stops issuing cursors at the deepest page and rejects deeper or malformed ones', async () => {
    prisma.$queryRaw.mockResolvedValueOnce(page(20));
    const deepest = await service.search(V, { q: 'x', type: 'communities', cursor: cursor(180) } as never);
    expect((deepest as { nextCursor?: string }).nextCursor).toBeUndefined();

    for (const bad of [cursor(200), cursor(-20), 'not-a-number', cursor(1.5)]) {
      await expect(service.search(V, { q: 'x', type: 'communities', cursor: bad } as never)).rejects.toThrow(
        BadRequestException,
      );
    }
  });

  it('records the query in recent searches and trims them to the newest 10', async () => {
    prisma.userRecentSearch.findMany.mockResolvedValueOnce([{ id: 'old-1' }, { id: 'old-2' }]);
    await service.search(V, { q: 'grace', type: 'blogs' } as never);
    expect(prisma.userRecentSearch.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ where: { userId_query: { userId: V, query: 'grace' } } }),
    );
    expect(prisma.userRecentSearch.findMany).toHaveBeenCalledWith(expect.objectContaining({ skip: 10 }));
    expect(prisma.userRecentSearch.deleteMany).toHaveBeenCalledWith({ where: { id: { in: ['old-1', 'old-2'] } } });
  });

  it('lists the 10 most recent searches and clears them', async () => {
    prisma.userRecentSearch.findMany.mockResolvedValueOnce([{ query: 'grace' }]);
    expect(await service.getRecent(V)).toEqual({ recent: [{ query: 'grace' }] });
    expect(prisma.userRecentSearch.findMany).toHaveBeenCalledWith(expect.objectContaining({ take: 10 }));
    expect(await service.clearRecent(V)).toEqual({ success: true });
    expect(prisma.userRecentSearch.deleteMany).toHaveBeenCalledWith({ where: { userId: V } });
  });
});
