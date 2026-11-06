import { Prisma } from '@prisma/client';

/**
 * SQL fragment: true when either user has blocked the other. `a` and `b` are
 * trusted SQL fragments (a bound parameter cast to uuid, or a column), never
 * raw user input.
 */
export function blockedEitherWaySql(a: Prisma.Sql, b: Prisma.Sql): Prisma.Sql {
  return Prisma.sql`EXISTS (
    SELECT 1 FROM user_blocks ub
    WHERE (ub.blocker_id = ${a} AND ub.blocked_id = ${b})
       OR (ub.blocker_id = ${b} AND ub.blocked_id = ${a})
  )`;
}
