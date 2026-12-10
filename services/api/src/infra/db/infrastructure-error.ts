import { Prisma } from '@prisma/client';

/** Prisma request-error codes that mean "the database is unreachable/overloaded", not "your query is wrong". */
const UNAVAILABLE_PRISMA_CODES = new Set([
  'P1000', // authentication failed against the database server
  'P1001', // can't reach database server
  'P1002', // database server reached but timed out
  'P1008', // operations timed out
  'P1017', // server closed the connection
  'P2024', // timed out fetching a connection from the pool
]);

const UNAVAILABLE_NODE_CODES = new Set([
  'ECONNREFUSED',
  'ECONNRESET',
  'ETIMEDOUT',
  'EPIPE',
  'ENOTFOUND',
]);

/**
 * True when `err` says a backing service (database, pool) is unavailable rather
 * than that the *request* is bad. Callers use it to answer 503 (retryable)
 * instead of mapping the failure onto a 4xx — in particular a 401 from the auth
 * guard makes clients discard a perfectly valid session.
 */
export function isInfrastructureError(err: unknown): boolean {
  if (
    err instanceof Prisma.PrismaClientInitializationError ||
    err instanceof Prisma.PrismaClientRustPanicError ||
    err instanceof Prisma.PrismaClientUnknownRequestError
  ) {
    return true;
  }
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    return UNAVAILABLE_PRISMA_CODES.has(err.code);
  }
  const code = (err as { code?: unknown } | null)?.code;
  return typeof code === 'string' && UNAVAILABLE_NODE_CODES.has(code);
}
