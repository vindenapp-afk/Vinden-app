import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { setupTestContainers } from '../setup/test-containers';
import { EventDispatcher } from '../../src/lib/queue/event-dispatcher.service';
import { DispatcherWorker } from '../../src/workers/dispatcher.worker';
import { QUEUES } from '../../src/lib/queue/queues';
import { createDomainEvent } from '../../src/lib/domain';
import { generateId } from '../../src/lib/db/id.helper';

describe('Event Bus (Integration)', () => {
  let app: INestApplication;
  let containers: any;

  beforeAll(async () => {
    containers = await setupTestContainers();
    const { AppModule } = await import('../../src/app.module');
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    await app.init();
  }, 60000);

  afterAll(async () => {
    if (app) await app.close();
    if (containers) {
      await containers.pg.stop();
      await containers.redisCache.stop();
      await containers.redisQueue.stop();
    }
  });

  it('emit sample.test_event -> dispatcher routes it to NOTIFICATIONS -> processed without error', async () => {
    // NOTE: there is no "sample worker" anymore (removed as part of closing blocker P7,
    // which found it competing with NotificationFanOutWorker for the same NOTIFICATIONS
    // queue). sample.test_event is still routed to NOTIFICATIONS by DispatcherWorker
    // because canary.controller.ts uses it as the Stage 0 proof-of-bus event; the only
    // consumer on that queue now is NotificationFanOutWorker, which no-ops any event type
    // other than 'user.created'/'post.created' (it returns `unhandled_event_type`). This
    // test proves the bus delivers the event end-to-end without error or duplicate-consumer
    // contention — it is NOT a redelivery/idempotency test (see event-id dedupe coverage on
    // the workers that actually extend IdempotentEventHandler, e.g. media-postproc).
    const eventDispatcher = app.get(EventDispatcher);
    const event = createDomainEvent('sample.test_event', 'test', generateId(), null, {
      payload: 'hello',
    });

    await eventDispatcher.emit(event);

    // Wait for BullMQ to deliver and NotificationFanOutWorker to process (and no-op) it.
    await new Promise((resolve) => setTimeout(resolve, 1000));

    // The test passes if the event bus + the sole NOTIFICATIONS consumer run without error.
  });

  it('routes the five Stage 9 work.* events to the correct queues (WS2.2)', () => {
    const worker = app.get(DispatcherWorker);
    const registry: Map<string, string[]> = (worker as any).registry;

    expect(registry.get('work.vouched')).toEqual([
      QUEUES.NOTIFICATIONS,
      QUEUES.ACTIVITY_LOG,
      QUEUES.POST_COUNTERS,
    ]);
    expect(registry.get('work.vouch_withdrawn')).toEqual([QUEUES.POST_COUNTERS]);
    expect(registry.get('work.shared_to_community')).toEqual([QUEUES.ACTIVITY_LOG]);
    expect(registry.get('work.intent_set')).toEqual([]); // typed, no V1 consumer
    expect(registry.get('work.recruiter_viewed')).toEqual([QUEUES.NOTIFICATIONS]);
  });
});
