import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../infra/db/prisma.service';
import { EventDispatcher } from '../../infra/queue/event-dispatcher.service';
import { createDomainEvent } from '../../infra/events/event-factory';
import { generateId } from '../../infra/db/id.helper';
import { loadEvidenceRows, toEvidencePayload, writeEvidenceSnapshot } from '../../domain/evidence';
import { CARD_COLS, CardRow, DiscoveryService } from './discovery.service';
import { ApplyDto, ListJobsDto } from './schemas/job.schema';

/**
 * Stage 7 (WS5.1 + WS5.3) — apply + applied list. Apply gates on the profile
 * résumé (`resume_required`), snapshots its media id immutably, and kills
 * duplicate applies at the UNIQUE constraint (409 `already_applied`; a genuine
 * retry replays via the Idempotency-Key interceptor before reaching here). The
 * applied list is informational (no withdraw); soft-deleted jobs stay as
 * "Position closed" tombstones (`removed: true`).
 */
@Injectable()
export class ApplicationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly dispatcher: EventDispatcher,
    private readonly discovery: DiscoveryService,
  ) {}

  async apply(viewerId: string, jobId: string, dto: ApplyDto) {
    const [job] = await this.prisma.$queryRaw<
      {
        id: string;
        status: string;
        deletedAt: Date | null;
        companyDeleted: Date | null;
        hiringContactId: string;
        companyCreatedBy: string;
        companyId: string;
        companyName: string;
        roleTitle: string;
      }[]
    >`
      SELECT j.id, j.status, j.deleted_at AS "deletedAt", c.deleted_at AS "companyDeleted",
             j.hiring_contact_id AS "hiringContactId", c.created_by AS "companyCreatedBy",
             c.id AS "companyId", c.name AS "companyName", j.role_title AS "roleTitle"
      FROM jobs j JOIN companies c ON c.id = j.company_id
      WHERE j.id = ${jobId}::uuid`;

    if (!job || job.deletedAt || job.companyDeleted || job.status === 'draft') {
      throw new NotFoundException('Job not found');
    }
    if (job.status === 'closed') throw new ConflictException('job_closed');
    if (job.status === 'paused') throw new ConflictException('job_paused');

    const resume = await this.prisma.candidateResume.findUnique({
      where: { userId: viewerId },
      select: { resumeMediaId: true },
    });
    if (!resume) throw new UnprocessableEntityException('resume_required');

    const applicationId = generateId();
    try {
      // The application and the frozen evidence package commit together, so a
      // company never sees an application without the evidence it was sent.
      await this.prisma.$transaction(async (tx) => {
        await tx.jobApplication.create({
          data: {
            id: applicationId,
            jobId,
            applicantId: viewerId,
            resumeMediaId: resume.resumeMediaId,
            coverLetter: dto.coverLetter ?? null,
            status: 'applied',
          },
        });
        await writeEvidenceSnapshot(tx, applicationId, viewerId);
      });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        throw new ConflictException('already_applied');
      }
      throw err;
    }

    await this.dispatcher.emit(
      createDomainEvent('application.submitted', 'job', jobId, viewerId, {
        applicationId,
        jobId,
        roleTitle: job.roleTitle,
        companyId: job.companyId,
        companyName: job.companyName,
        applicantId: viewerId,
        targetUserId: job.hiringContactId ?? job.companyCreatedBy,
      }),
    );

    const created = await this.prisma.jobApplication.findUnique({
      where: { id: applicationId },
      select: { id: true, status: true, appliedAt: true, resumeMediaId: true },
    });
    return created;
  }

  /** What the candidate shared with the company when applying (their own snapshot). */
  /**
   * Dry run of apply: exactly the evidence package an application made now
   * would freeze and send (same builder as writeEvidenceSnapshot), plus whether
   * a résumé is on file. Nothing is written.
   */
  async applyPreview(viewerId: string) {
    const [rows, resume] = await Promise.all([
      loadEvidenceRows(this.prisma as unknown as Prisma.TransactionClient, viewerId),
      this.prisma.candidateResume.findUnique({
        where: { userId: viewerId },
        select: { userId: true },
      }),
    ]);
    return { ...toEvidencePayload(rows, new Date()), hasResume: !!resume };
  }

  async sharedEvidence(viewerId: string, applicationId: string) {
    const row = await this.prisma.applicationEvidence.findFirst({
      where: { applicationId, application: { applicantId: viewerId } },
      select: { payload: true, payloadSha256: true, createdAt: true },
    });
    if (!row) throw new NotFoundException('Application not found');
    return { ...(row.payload as object), sha256: row.payloadSha256, sharedAt: row.createdAt };
  }

  /** WS5.3 — applied list; keeps soft-deleted jobs as tombstones. */
  async appliedList(viewerId: string, dto: ListJobsDto) {
    const cursor = this.decodeCursor(dto.cursor);
    const keyset = cursor
      ? Prisma.sql`AND (a.applied_at, a.id) < (${cursor.ts}::timestamptz, ${cursor.id}::uuid)`
      : Prisma.empty;
    const resumeKeywords = await this.loadResumeKeywords(viewerId);

    const rows = await this.prisma.$queryRaw<
      (CardRow & {
        appliedAt: Date;
        applicationId: string;
        applicationStatus: string;
        removed: boolean;
      })[]
    >`
      SELECT ${CARD_COLS}, a.applied_at AS "appliedAt", a.id AS "applicationId",
             a.status AS "applicationStatus",
             (j.deleted_at IS NOT NULL OR c.deleted_at IS NOT NULL) AS "removed"
      FROM job_applications a
      JOIN jobs j ON j.id = a.job_id
      JOIN companies c ON c.id = j.company_id
      JOIN users hc ON hc.id = j.hiring_contact_id
      WHERE a.applicant_id = ${viewerId}::uuid
        ${keyset}
      ORDER BY a.applied_at DESC, a.id DESC
      LIMIT ${dto.limit + 1}`;

    let nextCursor: string | undefined;
    if (rows.length > dto.limit) {
      nextCursor = this.encodeCursor(
        rows[dto.limit - 1].appliedAt,
        rows[dto.limit - 1].applicationId,
      );
      rows.length = dto.limit;
    }

    const cards = await this.discovery.hydrateCards(viewerId, rows, resumeKeywords);
    const items = cards.map((card, i) => ({
      ...card,
      application: {
        id: rows[i].applicationId,
        status: rows[i].applicationStatus,
        appliedAt: rows[i].appliedAt,
      },
    }));
    return { items, nextCursor };
  }

  private async loadResumeKeywords(userId: string): Promise<string[]> {
    const row = await this.prisma.candidateResume.findUnique({
      where: { userId },
      select: { keywords: true },
    });
    return ((row?.keywords as string[]) ?? []).map((k) => k.toLowerCase());
  }

  private encodeCursor(ts: Date, id: string): string {
    return Buffer.from(`${ts.toISOString()}|${id}`).toString('base64url');
  }

  private decodeCursor(raw: string | undefined): { ts: string; id: string } | null {
    if (!raw) return null;
    const decoded = Buffer.from(raw, 'base64url').toString('utf8');
    const sep = decoded.lastIndexOf('|');
    if (sep === -1) throw new BadRequestException('Invalid cursor');
    const ts = decoded.slice(0, sep);
    const id = decoded.slice(sep + 1);
    if (!ts || !id) throw new BadRequestException('Invalid cursor');
    return { ts, id };
  }
}
