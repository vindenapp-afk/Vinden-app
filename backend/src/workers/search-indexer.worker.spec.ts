import { Job } from 'bullmq';
import { SearchIndexerWorker } from './search-indexer.worker';
import { createDomainEvent } from '../lib/domain/events/event-factory';

describe('SearchIndexerWorker recovery', () => {
  it('retries a failed projection write without needing Redis', async () => {
    const prisma = {
      post: { findFirst: jest.fn().mockResolvedValue({
        contentText: 'searchable', authorId: 'author', visibility: 'everyone',
      }) },
      searchDocument: {
        upsert: jest.fn().mockRejectedValueOnce(new Error('database unavailable')).mockResolvedValue({}),
      },
    };
    const worker = new SearchIndexerWorker(prisma as any);
    const event = createDomainEvent('post.published', 'post', 'post-id', 'author', {});
    const job = { data: event } as Job<typeof event>;
    await expect(worker.process(job)).rejects.toThrow('database unavailable');
    await expect(worker.process(job)).resolves.toBeUndefined();
    expect(prisma.searchDocument.upsert).toHaveBeenCalledTimes(2);
  });

  it('removes a purged user projection on the deletion event', async () => {
    const prisma = {
      user: { findFirst: jest.fn().mockResolvedValue(null) },
      searchDocument: { deleteMany: jest.fn().mockResolvedValue({ count: 1 }) },
    };
    const worker = new SearchIndexerWorker(prisma as any);
    await worker.handle(createDomainEvent('user.deleted', 'user', 'user-id', null, {}));
    expect(prisma.searchDocument.deleteMany).toHaveBeenCalledWith({ where: { entityId: 'user-id' } });
  });
});
