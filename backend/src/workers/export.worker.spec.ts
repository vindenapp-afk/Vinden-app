import { ExportWorker } from './export.worker';
import { DomainEvent } from '../lib/domain/events/event-envelope';
import {
  createMockPrismaService,
  MockPrismaService,
} from '../../test/factories/prisma-mock.factory';

function makeEvent(userId = 'user-1'): DomainEvent {
  return {
    event_id: 'evt-1',
    type: 'account.export_requested',
    occurred_at: new Date().toISOString(),
    actor_id: userId,
    entity_type: 'user',
    entity_id: userId,
    payload: { userId },
  };
}

describe('ExportWorker', () => {
  let worker: ExportWorker;
  let prisma: MockPrismaService;
  let storage: { putObject: jest.Mock; generatePresignedGetUrl: jest.Mock };
  let dispatcher: { emit: jest.Mock };
  let redis: { del: jest.Mock };

  beforeEach(() => {
    prisma = createMockPrismaService();
    storage = {
      putObject: jest.fn().mockResolvedValue(undefined),
      generatePresignedGetUrl: jest.fn().mockResolvedValue('https://s3/presigned'),
    };
    dispatcher = { emit: jest.fn().mockResolvedValue(undefined) };
    redis = { del: jest.fn().mockResolvedValue(1) };

    worker = new ExportWorker(prisma as any, storage as any, dispatcher as any);
    (worker as any).redis = redis; // property-injected in prod (IdempotentEventHandler)

    // gather() reads — default everything to empty
    prisma.user.findUnique.mockResolvedValue({ id: 'user-1', deletedAt: null });
    for (const model of [
      'roleProfile',
      'userExperience',
      'userEducation',
      'userSkill',
      'userSocialLink',
      'userTopic',
      'post',
      'comment',
      'userConnection',
      'communityMember',
      'jobApplication',
      'workVouch',
    ]) {
      (prisma as any)[model].findMany.mockResolvedValue([]);
    }
    prisma.userNotificationSettings.findUnique.mockResolvedValue(null);
  });

  it('uploads a private JSON and emits an actor-less account.export_ready', async () => {
    await worker.handle(makeEvent());

    expect(storage.putObject).toHaveBeenCalledTimes(1);
    const [key, body, contentType] = storage.putObject.mock.calls[0];
    expect(key).toMatch(/^exports\/user-1\/.+\.json$/);
    expect(contentType).toBe('application/json');
    expect(() => JSON.parse(body)).not.toThrow();

    expect(storage.generatePresignedGetUrl).toHaveBeenCalledWith(key, 86_400);
    expect(redis.del).toHaveBeenCalledWith('export:inflight:user-1');

    expect(dispatcher.emit).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'account.export_ready',
        // actor-less so the fan-out skip-own-action rule can't drop it
        actor_id: null,
        payload: expect.objectContaining({
          targetUserId: 'user-1',
          url: 'https://s3/presigned',
        }),
      }),
    );
  });

  it('no-ops (without retrying) for a purged/missing user', async () => {
    prisma.user.findUnique.mockResolvedValue(null);

    await expect(worker.handle(makeEvent())).resolves.toBeUndefined();

    expect(storage.putObject).not.toHaveBeenCalled();
    expect(dispatcher.emit).not.toHaveBeenCalled();
  });

  it('ignores other event types', async () => {
    await worker.handle({ ...makeEvent(), type: 'post.published' } as DomainEvent);
    expect(prisma.user.findUnique).not.toHaveBeenCalled();
  });

  it('propagates storage failures so BullMQ retries', async () => {
    storage.putObject.mockRejectedValue(new Error('S3 down'));

    await expect(worker.handle(makeEvent())).rejects.toThrow('S3 down');
    expect(dispatcher.emit).not.toHaveBeenCalled();
  });
});
