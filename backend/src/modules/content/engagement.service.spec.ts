import { NotFoundException } from '@nestjs/common';
import { EngagementService } from './engagement.service';

const model = (...fns: string[]) =>
  Object.fromEntries(fns.map((f) => [f, jest.fn()])) as Record<string, jest.Mock>;

/** Only the delegates EngagementService touches on these code paths. */
function createPrisma() {
  return {
    post: model('findFirst'),
    comment: model('findFirst', 'create', 'findMany', 'findUnique'),
    commentReaction: model('create', 'deleteMany'),
    repost: model('findUnique', 'create', 'delete'),
    postSave: model('findUnique', 'create', 'delete'),
    postAuthorMute: model('upsert'),
    $queryRaw: jest.fn(),
    $transaction: jest.fn(),
  };
}
type MockPrisma = ReturnType<typeof createPrisma>;

const AUTHOR = 'author-1';
const VIEWER = 'viewer-1';
const POST = 'post-1';

/**
 * Engagement writes must follow the same visibility rules as reading a post.
 * Regression: `requirePost` only checked `status === 'published'`, so anyone who
 * knew a post id could react / comment / save / repost a post they were not
 * allowed to read (connections-only, private community, blocked author).
 */
describe('EngagementService — engagement follows post visibility', () => {
  let service: EngagementService;
  let prisma: MockPrisma;
  let dispatcher: { emit: jest.Mock; record: jest.Mock };

  const livePost = {
    id: POST,
    authorId: AUTHOR,
    status: 'published',
    communityId: null,
    postType: 'text',
  };

  beforeEach(() => {
    prisma = createPrisma();
    dispatcher = { emit: jest.fn(), record: jest.fn() };
    service = new EngagementService(prisma as any, dispatcher as any, {} as any);
    prisma.post.findFirst.mockResolvedValue(livePost);
  });

  describe('when the viewer cannot see the post', () => {
    beforeEach(() => {
      prisma.$queryRaw.mockResolvedValue([{ ok: false }]);
    });

    it.each([
      ['react', (s: EngagementService) => s.react(VIEWER, POST, { reactionType: 'like' } as any)],
      [
        'comment',
        (s: EngagementService) => s.addComment(VIEWER, POST, { contentText: 'hi' } as any),
      ],
      ['listComments', (s: EngagementService) => s.listComments(VIEWER, POST, {} as any)],
      ['toggleSave', (s: EngagementService) => s.toggleSave(VIEWER, POST)],
      ['toggleRepost', (s: EngagementService) => s.toggleRepost(VIEWER, POST)],
      ['share', (s: EngagementService) => s.share(VIEWER, POST)],
      ['muteAuthor', (s: EngagementService) => s.muteAuthor(VIEWER, POST)],
    ])('%s is refused with 404 and writes nothing', async (_name, call) => {
      await expect(call(service)).rejects.toThrow(NotFoundException);
      expect(prisma.comment.create).not.toHaveBeenCalled();
      expect(prisma.repost.create).not.toHaveBeenCalled();
      expect(prisma.postSave.create).not.toHaveBeenCalled();
      expect(dispatcher.emit).not.toHaveBeenCalled();
    });

    it('likeComment is refused when the parent post is not visible', async () => {
      prisma.comment.findFirst.mockResolvedValue({ id: 'c1', postId: POST, authorId: AUTHOR });
      await expect(service.likeComment(VIEWER, 'c1')).rejects.toThrow(NotFoundException);
      expect(prisma.commentReaction.create).not.toHaveBeenCalled();
    });

    it('reportComment is refused when the parent post is not visible', async () => {
      prisma.comment.findFirst.mockResolvedValue({
        id: 'c1',
        postId: POST,
        authorId: AUTHOR,
        post: { communityId: null },
      });
      await expect(service.reportComment(VIEWER, 'c1', { reason: 'spam' } as any)).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('visibility is evaluated by the shared predicate', () => {
    it('queries visibility for a non-author and lets a visible post through', async () => {
      prisma.$queryRaw.mockResolvedValue([{ ok: true }]);
      prisma.postSave.findUnique.mockResolvedValue(null);
      prisma.postSave.create.mockResolvedValue({});

      await expect(service.toggleSave(VIEWER, POST)).resolves.toBeDefined();
      expect(prisma.$queryRaw).toHaveBeenCalledTimes(1);
    });

    it('does not spend a visibility query when the author acts on their own post', async () => {
      prisma.postSave.findUnique.mockResolvedValue(null);
      prisma.postSave.create.mockResolvedValue({});

      await service.toggleSave(AUTHOR, POST);
      expect(prisma.$queryRaw).not.toHaveBeenCalled();
    });
  });
});
