import { Injectable } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { QUEUES } from './queues';
import { DomainEvent } from '../domain';

@Injectable()
export class EventDispatcher {
  constructor(@InjectQueue(QUEUES.DOMAIN_EVENTS) private queue: Queue) {}

  async emit(event: DomainEvent): Promise<void> {
    await this.queue.add(event.type, event, {
      jobId: event.event_id,
      removeOnComplete: { age: 3600 },
      removeOnFail: { age: 86400 },
    });
  }
}
