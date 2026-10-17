import { MessageFlowService } from './message-flow.service';

// The inbox pages with skip: 1 past the cursor row. It used to return the
// popped extra row as the cursor, so one conversation per page boundary never
// appeared in the inbox. Walk every page and expect each conversation once.
describe('MessageFlowService.listInbox pagination', () => {
  it('returns all 23 conversations exactly once across pages of 10', async () => {
    const U = 'user-1';
    const rows = Array.from({ length: 23 }, (_, i) => ({
      conversationId: `conv-${i}`,
      userId: U,
      isPinned: false,
      isMuted: false,
      lastReadAt: null,
      conversation: { id: `conv-${i}`, type: 'group', title: `Group ${i}`, lastMessageId: null },
    }));
    const prisma = {
      conversationParticipant: {
        findMany: jest.fn(async (args: { take: number; skip?: number; cursor?: { conversationId_userId: { conversationId: string } } }) => {
          let start = 0;
          if (args.cursor) {
            start = rows.findIndex((r) => r.conversationId === args.cursor!.conversationId_userId.conversationId);
            if (start === -1) return [];
          }
          start += args.skip ?? 0;
          return rows.slice(start, start + args.take);
        }),
      },
      user: { findMany: jest.fn().mockResolvedValue([]) },
      message: { findUnique: jest.fn().mockResolvedValue(null) },
    };
    const service = new MessageFlowService(
      prisma as never,
      {} as never,
      { isOnline: jest.fn() } as never,
      { directPeerId: jest.fn() } as never,
      {} as never,
      {} as never,
      {} as never,
    );
    jest.spyOn(service, 'getUnreadCounts').mockResolvedValue({ conversations: {} } as never);

    const seen: string[] = [];
    let cursor: string | undefined;
    for (let page = 0; page < 10; page++) {
      const res = await service.listInbox(U, { limit: 10, cursor });
      seen.push(...res.conversations.map((i: { conversationId: string }) => i.conversationId));
      if (!res.nextCursor) break;
      cursor = res.nextCursor;
    }
    expect(seen).toEqual(rows.map((r) => r.conversationId));
  });
});
