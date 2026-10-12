import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../db/prisma.service';
import { EventOutbox } from './event-outbox.service';
import { DomainEvent } from '../domain';

@Injectable()
export class EventDispatcher {
  constructor(
    private readonly outbox: EventOutbox,
    private readonly prisma: PrismaService,
  ) {}

  record(tx: Prisma.TransactionClient, event: DomainEvent): Promise<void> {
    return this.outbox.record(tx, event);
  }

  async emit(event: DomainEvent): Promise<void> {
    await this.record(this.prisma, event);
    await this.outbox.deliver(event.event_id);
  }
}
