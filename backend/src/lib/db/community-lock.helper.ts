import { Prisma } from '@prisma/client';

/**
 * Stage 5 (WS4.1) — serialize all role-composition mutations for a single
 * community. Cross-row invariants (≤5 admins / ≤15 moderators / ≤25 analysts,
 * ≥1 admin) can't be expressed as constraints, so every role set/change,
 * ban/remove, and privileged leave runs inside a transaction that first takes a
 * transaction-scoped advisory lock keyed on the community id. The lock releases
 * automatically on commit/rollback; different communities never contend.
 *
 * `hashtextextended` gives a stable bigint from the key string; the constant
 * second arg is just the hash seed. Call this as the FIRST statement inside a
 * `withTransaction` callback, before reading role counts.
 */
export async function acquireCommunityRolesLock(
  tx: Prisma.TransactionClient,
  communityId: string,
): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${'community-roles:' + communityId}, 0))`;
}

/** DB-enforced per-community role caps (README / arch §12.1). */
export const ROLE_CAPS = {
  admin: 5,
  moderator: 15,
  analyst: 25,
} as const;
