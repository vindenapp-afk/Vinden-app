import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../db/prisma.service';

export type Reservation = {
  claimed: boolean;
  record: {
    fingerprint: string;
    state: string;
    statusCode: number | null;
    body: Prisma.JsonValue | null;
  };
};

/** Legacy location retained for imports; correctness no longer depends on cache Redis. */
@Injectable()
export class IdempotencyStore {
  constructor(private readonly prisma: PrismaService) {}

  async reserve(id: string, fingerprint: string): Promise<Reservation> {
    try {
      const record = await this.prisma.idempotencyRecord.create({
        data: { id, fingerprint, expiresAt: new Date(Date.now() + 86_400_000) },
      });
      return { claimed: true, record };
    } catch (e) {
      if (!(e instanceof Prisma.PrismaClientKnownRequestError) || e.code !== 'P2002') throw e;
      const record = await this.prisma.idempotencyRecord.findUniqueOrThrow({ where: { id } });
      return { claimed: false, record };
    }
  }

  async complete(id: string, statusCode: number, body: unknown): Promise<void> {
    await this.prisma.idempotencyRecord.update({
      where: { id },
      data: {
        state: 'completed',
        statusCode,
        body: body == null ? Prisma.JsonNull : JSON.parse(JSON.stringify(body)),
      },
    });
  }

  async uncertain(id: string): Promise<void> {
    await this.prisma.idempotencyRecord.update({ where: { id }, data: { state: 'uncertain' } });
  }
}
