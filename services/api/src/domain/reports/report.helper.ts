import { Prisma, ReportEntityType, ReportStatus } from '@prisma/client';
import { PrismaService } from '../../infra/db/prisma.service';
import { generateId } from '../../infra/db/id.helper';

/**
 * Stage 5 / WS7.1 — shared `reports` table helper (arch §4.7 cross-cutting).
 * Content (post reports) and communities (comment/member reports + panel
 * actions) both go through here so neither module reaches into the other's
 * services for report work, and every report carries a `community_id` scope for
 * the moderator panel.
 */

export interface FileReportInput {
  reporterId: string;
  entityType: ReportEntityType;
  entityId: string;
  reason: string;
  detail?: string | null;
  communityId?: string | null;
}

/**
 * Idempotent on (reporter, entityType, entityId) — a duplicate report is a
 * success (`created: false`). Returns whether a new row was written.
 */
export async function fileReport(
  prisma: PrismaService,
  input: FileReportInput,
): Promise<{ created: boolean }> {
  try {
    await prisma.report.create({
      data: {
        id: generateId(),
        reporterId: input.reporterId,
        entityType: input.entityType,
        entityId: input.entityId,
        communityId: input.communityId ?? null,
        reason: input.reason,
        detail: input.detail ?? null,
      },
    });
    return { created: true };
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
      return { created: false };
    }
    throw err;
  }
}

/** Transition a report to a terminal moderator decision. */
export async function resolveReport(
  tx: Prisma.TransactionClient,
  reportId: string,
  action: Extract<ReportStatus, 'actioned' | 'dismissed'>,
): Promise<void> {
  await tx.report.update({ where: { id: reportId }, data: { status: action } });
}
