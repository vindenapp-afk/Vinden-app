import { Prisma } from '@prisma/client';
import { PrismaService } from './prisma.service';

/** Typed wrapper for $queryRaw — used for FTS, locking, advisory locks */
export async function rawQuery<T>(prisma: PrismaService, sql: Prisma.Sql): Promise<T[]> {
  return prisma.$queryRaw<T[]>(sql);
}

/** Typed wrapper for $executeRaw — used for mutations via raw SQL */
export async function rawExecute(prisma: PrismaService, sql: Prisma.Sql): Promise<number> {
  return prisma.$executeRaw(sql);
}
