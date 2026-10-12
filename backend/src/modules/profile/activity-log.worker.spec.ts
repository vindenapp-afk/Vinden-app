import { ActivityLogWorker } from './activity-log.worker';
import {
  createMockPrismaService,
  MockPrismaService,
} from '../../../test/factories/prisma-mock.factory';
import { DomainEvent } from '../../lib/domain/events/event-envelope';

function makeEvent(overrides: Partial<DomainEvent> = {}): DomainEvent {
  return {
    event_id: 'evt-1',
    type: 'profile.updated',
    occurred_at: new Date().toISOString(),
    actor_id: 'user-1',
    entity_type: 'User',
    entity_id: 'user-1',
    payload: {},
    ...overrides,
  } as DomainEvent;
}

describe('ActivityLogWorker', () => {
  let worker: ActivityLogWorker;
  let prisma: MockPrismaService;

  beforeEach(() => {
    prisma = createMockPrismaService();
    prisma.$executeRaw.mockResolvedValue(1);
    worker = new ActivityLogWorker(prisma as any);
  });

  it('exposes "activity-log" as its consumer name', () => {
    expect(worker.consumerName).toBe('activity-log');
  });

  it('skips events with no actor_id', async () => {
    await worker.handle(makeEvent({ actor_id: null }));

    expect(prisma.activityLog.create).not.toHaveBeenCalled();
  });

  it('ignores unhandled event types', async () => {
    await worker.handle(makeEvent({ type: 'media.uploaded' as any }));

    expect(prisma.activityLog.create).not.toHaveBeenCalled();
  });

  it.each([
    ['connection.requested', 'Requested a connection'],
    ['connection.accepted', 'Accepted a connection'],
    ['community.joined', 'Joined a community'],
    ['onboarding.completed', 'Joined Hatch'],
    ['experience.added', 'Added a new experience'],
    ['profile.updated', 'Updated their profile'],
    ['user.topics_set', 'Updated their interests'],
  ])('maps %s to the display string %j', async (type, displayString) => {
    const event = makeEvent({ type: type as any, entity_type: 'Entity', entity_id: 'entity-1' });

    await worker.handle(event);

    expect(prisma.activityLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        userId: 'user-1',
        activityType: type,
        entityType: 'Entity',
        entityId: 'entity-1',
        displayString,
      }),
    });
  });
});
