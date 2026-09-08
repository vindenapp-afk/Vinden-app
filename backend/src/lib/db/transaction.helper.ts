import { Prisma } from '@prisma/client';
import { PrismaService } from './prisma.service';

export async function withTransaction<T>(
  prisma: PrismaService,
  fn: (tx: Prisma.TransactionClient) => Promise<T>,
  options?: { isolationLevel?: Prisma.TransactionIsolationLevel; timeout?: number },
): Promise<T> {
  return prisma.$transaction(fn, {
    isolationLevel: options?.isolationLevel ?? 'ReadCommitted',
    timeout: options?.timeout ?? 10_000,
  });
}
