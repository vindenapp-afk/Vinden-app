import { AnalyticsRollupWorker } from './analytics-rollup.worker';
import { DomainEvent } from '../lib/domain/events/event-envelope';

function makeEvent(partial: Partial<DomainEvent>): DomainEvent {
  return {
    event_id: 'evt-1',
    type: 'community.joined',
    occurred_at: '2026-07-09T14:30:00.000Z',
    actor_id: 'user-1',
    entity_type: 'Community',
    entity_id: 'community-1',
    payload: {},
    ...partial,
  };
}

describe('AnalyticsRollupWorker', () => {
  let worker: AnalyticsRollupWorker;
  let prisma: any;

  beforeEach(() => {
    prisma = {
      community: { findUnique: jest.fn().mockResolvedValue({ memberCount: 4 }) },
      post: { findUnique: jest.fn() },
      $executeRaw: jest.fn().mockResolvedValue(1),
    };
    prisma.$transaction = jest.fn(async (run: (tx: any) => Promise<void>) => run(prisma));
    worker = new AnalyticsRollupWorker(prisma);
  });

  it('rolls up community.joined into a members_joined increment', async () => {
    await worker.handle(
      makeEvent({ type: 'community.joined', payload: { communityId: 'community-1' } }),
    );
    expect(prisma.$executeRaw).toHaveBeenCalledTimes(2);
  });

  it('resolves community from the backing post for post.liked and no-ops for non-community posts', async () => {
    prisma.post.findUnique.mockResolvedValue({ communityId: null });
    await worker.handle(
      makeEvent({ type: 'post.liked', entity_type: 'post', entity_id: 'post-9', payload: {} }),
    );
    expect(prisma.post.findUnique).toHaveBeenCalled();
    expect(prisma.$executeRaw).not.toHaveBeenCalled(); // non-community post → no-op
  });

  it('rolls up a community post (post.liked on a community post → reactions)', async () => {
    prisma.post.findUnique.mockResolvedValue({ communityId: 'community-7' });
    await worker.handle(
      makeEvent({ type: 'post.liked', entity_type: 'post', entity_id: 'post-9', payload: {} }),
    );
    expect(prisma.$executeRaw).toHaveBeenCalledTimes(2);
  });

  it('ignores event types that do not map to a metric', async () => {
    await worker.handle(makeEvent({ type: 'community.updated', payload: { communityId: 'c1' } }));
    expect(prisma.$executeRaw).not.toHaveBeenCalled();
  });

  it('creates a baseline row on community.created (no counter column)', async () => {
    await worker.handle(
      makeEvent({ type: 'community.created', payload: { communityId: 'community-1' } }),
    );
    expect(prisma.$executeRaw).toHaveBeenCalledTimes(2);
  });

  it('does not increment when a receipt already exists', async () => {
    prisma.$executeRaw.mockResolvedValueOnce(0);
    await worker.handle(makeEvent({ payload: { communityId: 'community-1' } }));
    expect(prisma.$executeRaw).toHaveBeenCalledTimes(1);
  });
});
