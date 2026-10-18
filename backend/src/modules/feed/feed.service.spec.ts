import { BadRequestException } from '@nestjs/common';
import { FeedService } from './feed.service';

const V = '00000000-0000-0000-0000-00000000000a';
const cursorOf = (createdAt: string, id: string) => Buffer.from(`${createdAt}|${id}`).toString('base64url');

const row = (i: number) => {
  const ts = new Date(Date.UTC(2026, 9, 17, 12, 0, 60 - i));
  return {
    id: `00000000-0000-0000-0000-${String(i).padStart(12, '0')}`,
    author_id: '00000000-0000-0000-0000-0000000000aa',
    post_type: 'text',
    content_text: `post ${i}`,
    status: 'published',
    visibility: 'everyone',
    community_id: null,
    location: null,
    like_count: 1,
    comment_count: 2,
    repost_count: 0,
    share_count: 0,
    save_count: 0,
    created_at: ts,
    edited_at: null,
    is_repost_of: null,
    username: 'pat',
    first_name: 'Pat',
    last_name: null,
    avatar_url: null,
    headline: null,
    is_verified: false,
    blog_title: null,
    blog_description: null,
    work_title: null,
    work_description: null,
    work_vouch_count: null,
    work_view_count: null,
    sort_ts: ts,
    topic_match: false,
    viewer_connection_state: null,
  };
};

describe('FeedService.home', () => {
  let prisma: { $queryRaw: jest.Mock; postMedia: { findMany: jest.Mock }; mediaAsset: { findMany: jest.Mock } };
  let content: { viewerFlags: jest.Mock };
  let service: FeedService;

  beforeEach(() => {
    prisma = {
      $queryRaw: jest.fn().mockResolvedValue([]),
      postMedia: { findMany: jest.fn().mockResolvedValue([]) },
      mediaAsset: { findMany: jest.fn().mockResolvedValue([]) },
    };
    content = {
      viewerFlags: jest.fn(async (_v: string, ids: string[]) =>
        Object.fromEntries(ids.map((id) => [id, { myReaction: null, isSaved: false, isReposted: false }])),
      ),
    };
    service = new FeedService(prisma as never, content as never, { getCdnUrl: jest.fn() } as never);
  });

  it('returns limit items and a cursor built from the last returned row', async () => {
    const rows = [row(1), row(2), row(3)];
    prisma.$queryRaw.mockResolvedValue(rows);
    const res = await service.home(V, { limit: 2 } as never);
    expect(res.items.map((i: { id: string }) => i.id)).toEqual([row(1).id, row(2).id]);
    expect(res.nextCursor).toBe(cursorOf(row(2).sort_ts.toISOString(), row(2).id));
    expect(res.isEmpty).toBe(false);
    expect(content.viewerFlags).toHaveBeenCalledWith(V, [row(1).id, row(2).id]);
  });

  it('has no cursor on the last page and flags an empty feed', async () => {
    const res = await service.home(V, { limit: 20 } as never);
    expect(res).toEqual({ items: [], nextCursor: undefined, isEmpty: true });
  });

  it('accepts a cursor it issued', async () => {
    await expect(
      service.home(V, { limit: 20, cursor: cursorOf('2026-10-17T12:00:00.000Z', row(1).id) } as never),
    ).resolves.toBeDefined();
  });

  it.each([
    ['no separator', Buffer.from('garbage').toString('base64url')],
    ['empty timestamp', cursorOf('', row(1).id)],
    ['bad timestamp', cursorOf('not-a-date', row(1).id)],
    ['bad id', cursorOf('2026-10-17T12:00:00.000Z', 'x; DROP TABLE posts')],
  ])('400s on a malformed cursor (%s) before any query', async (_name, cursor) => {
    await expect(service.home(V, { limit: 20, cursor } as never)).rejects.toThrow(BadRequestException);
    expect(prisma.$queryRaw).not.toHaveBeenCalled();
  });
});
