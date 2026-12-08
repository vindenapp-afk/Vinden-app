import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../infra/db/prisma.service';
import { withTransaction } from '../../infra/db/transaction.helper';
import { EventDispatcher } from '../../infra/queue/event-dispatcher.service';
import { createDomainEvent } from '../../infra/events/event-factory';
import { generateId } from '../../infra/db/id.helper';
import { assertRecruiter } from '../../domain/company-access';
import { MembersService } from './members.service';
import {
  InterviewListDto,
  ScheduleInterviewDto,
  UpdateInterviewDto,
} from './schemas/company.schema';

// Safety caps for lists the v1 API returns whole (no cursor). Far above
// realistic sizes, so responses are unchanged in practice; they stop one
// request from loading an unbounded table. Paginating these is a breaking
// change, proposed in docs/api/API-AUDIT.md (B4).
const MAX_INTERVIEWS_PER_APPLICATION = 100;

const INTERVIEW_RANK = 3; // applied<under_review<shortlisted<interview
const APPLICATION_RANK: Record<string, number> = {
  applied: 0,
  under_review: 1,
  shortlisted: 2,
  interview: 3,
  offered: 4,
};

/**
 * Stage 8 (WS7) — interviews (company-module-owned). Scheduling is conflict-
 * blocked (company-scoped — a candidate's interviews at OTHER companies are
 * recruitment-isolated data, §15.2) and auto-advances the application to
 * `interview` when it's below that stage.
 */
@Injectable()
export class InterviewsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly dispatcher: EventDispatcher,
    private readonly members: MembersService,
  ) {}

  // ---- Schedule -----------------------------------------------------------

  async schedule(userId: string, applicationId: string, dto: ScheduleInterviewDto) {
    const app = await this.loadApplication(applicationId);
    await assertRecruiter(this.prisma, app.companyId, userId);

    if (isTerminal(app.status)) throw new ConflictException('application_terminal');
    const scheduledAt = new Date(dto.scheduledAt);
    if (scheduledAt.getTime() <= Date.now()) {
      throw new BadRequestException('scheduled_at_in_past');
    }
    if (dto.assignedTo) {
      const ok = await this.members.isMember(app.companyId, dto.assignedTo);
      if (!ok) throw new UnprocessableEntityException('assignee_not_member');
    }

    const interviewId = generateId();
    const advance = APPLICATION_RANK[app.status] < INTERVIEW_RANK;

    await withTransaction(this.prisma, async (tx) => {
      await this.assertNoConflict(
        tx,
        app.companyId,
        app.applicantId,
        dto.assignedTo ?? null,
        scheduledAt,
        dto.durationMinutes,
        null,
      );
      await tx.interview.create({
        data: {
          id: interviewId,
          applicationId,
          scheduledAt,
          durationMinutes: dto.durationMinutes,
          mode: dto.mode,
          locationOrLink: dto.locationOrLink ?? null,
          assignedTo: dto.assignedTo ?? null,
          notes: dto.notes ?? null,
          createdBy: userId,
        },
      });
      if (advance) {
        await tx.jobApplication.update({
          where: { id: applicationId },
          data: { status: 'interview' },
        });
      }
    });

    // Post-commit events. One status event (not two) — only when we advanced.
    if (advance) {
      await this.dispatcher.emit(
        createDomainEvent('application.status_changed', 'job', app.jobId, userId, {
          applicationId,
          jobId: app.jobId,
          roleTitle: app.roleTitle,
          companyId: app.companyId,
          from: app.status,
          to: 'interview',
          targetUserId: app.applicantId,
        }),
      );
    }
    await this.dispatcher.emit(
      createDomainEvent('interview.scheduled', 'job', app.jobId, userId, {
        interviewId,
        applicationId,
        jobId: app.jobId,
        roleTitle: app.roleTitle,
        companyId: app.companyId,
        scheduledAt: scheduledAt.toISOString(),
        targetUserId: app.applicantId,
      }),
    );
    return { id: interviewId, status: 'scheduled' };
  }

  // ---- Patch (reschedule / status / notes) --------------------------------

  async patch(userId: string, interviewId: string, dto: UpdateInterviewDto) {
    const interview = await this.prisma.interview.findUnique({ where: { id: interviewId } });
    if (!interview) throw new NotFoundException('interview_not_found');
    const app = await this.loadApplication(interview.applicationId);
    await assertRecruiter(this.prisma, app.companyId, userId);

    // Completed/cancelled rows are frozen (notes-only edits allowed).
    const frozen = interview.status !== 'scheduled';
    if (frozen) {
      const onlyNotes = Object.keys(dto).every((k) => k === 'notes');
      if (!onlyNotes) throw new ConflictException('interview_frozen');
    }
    if (dto.status && dto.status !== 'completed' && dto.status !== 'cancelled') {
      throw new ConflictException('illegal_interview_status');
    }

    const newScheduledAt = dto.scheduledAt ? new Date(dto.scheduledAt) : interview.scheduledAt;
    const newDuration = dto.durationMinutes ?? interview.durationMinutes;
    const newAssignee = dto.assignedTo === undefined ? interview.assignedTo : dto.assignedTo;
    const reschedule =
      (dto.scheduledAt && newScheduledAt.getTime() !== interview.scheduledAt.getTime()) ||
      (dto.durationMinutes && newDuration !== interview.durationMinutes) ||
      (dto.assignedTo !== undefined && newAssignee !== interview.assignedTo);

    if (dto.assignedTo) {
      const ok = await this.members.isMember(app.companyId, dto.assignedTo);
      if (!ok) throw new UnprocessableEntityException('assignee_not_member');
    }

    await withTransaction(this.prisma, async (tx) => {
      if (reschedule && interview.status === 'scheduled') {
        await this.assertNoConflict(
          tx,
          app.companyId,
          app.applicantId,
          newAssignee,
          newScheduledAt,
          newDuration,
          interviewId,
        );
      }
      await tx.interview.update({
        where: { id: interviewId },
        data: {
          scheduledAt: dto.scheduledAt ? newScheduledAt : undefined,
          durationMinutes: dto.durationMinutes ?? undefined,
          mode: dto.mode ?? undefined,
          locationOrLink: dto.locationOrLink === undefined ? undefined : dto.locationOrLink,
          assignedTo: dto.assignedTo === undefined ? undefined : dto.assignedTo,
          notes: dto.notes === undefined ? undefined : dto.notes,
          status: dto.status ?? undefined,
        },
      });
    });

    if (dto.status === 'cancelled') {
      await this.dispatcher.emit(
        createDomainEvent('interview.cancelled', 'job', app.jobId, userId, {
          interviewId,
          applicationId: interview.applicationId,
          jobId: app.jobId,
          roleTitle: app.roleTitle,
          companyId: app.companyId,
          scheduledAt: interview.scheduledAt.toISOString(),
          targetUserId: app.applicantId,
        }),
      );
    }
    return { id: interviewId, status: dto.status ?? interview.status };
  }

  // ---- Lists --------------------------------------------------------------

  async listByCompany(userId: string, companyId: string, dto: InterviewListDto) {
    await this.assertLive(companyId);
    await assertRecruiter(this.prisma, companyId, userId);

    const status = dto.tab; // upcoming maps to 'scheduled'
    const statusValue = status === 'upcoming' ? 'scheduled' : status;
    const asc = status === 'upcoming';
    const cursor = decodeCursor(dto.cursor);

    const keyset = cursor
      ? asc
        ? Prisma.sql`AND (i.scheduled_at, i.id) > (${cursor.ts}::timestamptz, ${cursor.id}::uuid)`
        : Prisma.sql`AND (i.scheduled_at, i.id) < (${cursor.ts}::timestamptz, ${cursor.id}::uuid)`
      : Prisma.empty;
    const order = asc
      ? Prisma.sql`ORDER BY i.scheduled_at ASC, i.id ASC`
      : Prisma.sql`ORDER BY i.scheduled_at DESC, i.id DESC`;

    const rows = await this.prisma.$queryRaw<
      {
        id: string;
        applicationId: string;
        scheduledAt: Date;
        durationMinutes: number;
        mode: string;
        status: string;
        assignedTo: string | null;
        applicantId: string;
        roleTitle: string;
        firstName: string | null;
        lastName: string | null;
        headline: string | null;
      }[]
    >`
      SELECT i.id AS "id", i.application_id AS "applicationId", i.scheduled_at AS "scheduledAt",
             i.duration_minutes AS "durationMinutes", i.mode AS "mode", i.status AS "status",
             i.assigned_to AS "assignedTo",
             a.applicant_id AS "applicantId", j.role_title AS "roleTitle",
             u.first_name AS "firstName", u.last_name AS "lastName", u.headline AS "headline"
      FROM interviews i
      JOIN job_applications a ON a.id = i.application_id
      JOIN jobs j ON j.id = a.job_id
      JOIN users u ON u.id = a.applicant_id
      WHERE j.company_id = ${companyId}::uuid AND i.status = ${statusValue}::interview_status
        ${keyset}
      ${order}
      LIMIT ${dto.limit + 1}`;

    let nextCursor: string | undefined;
    if (rows.length > dto.limit) {
      const last = rows[dto.limit - 1];
      nextCursor = encodeCursor(last.scheduledAt, last.id);
      rows.length = dto.limit;
    }

    return {
      items: rows.map((r) => ({
        interviewId: r.id,
        applicationId: r.applicationId,
        scheduledAt: r.scheduledAt,
        durationMinutes: r.durationMinutes,
        mode: r.mode,
        status: r.status,
        assignedTo: r.assignedTo,
        roleTitle: r.roleTitle,
        candidate: {
          userId: r.applicantId,
          name: [r.firstName, r.lastName].filter(Boolean).join(' ').trim() || null,
          headline: r.headline,
        },
      })),
      nextCursor,
    };
  }

  /** Applicant-detail section: interviews for one application (recruiter-gated). */
  async listForApplication(userId: string, applicationId: string) {
    const app = await this.loadApplication(applicationId);
    await assertRecruiter(this.prisma, app.companyId, userId);
    return this.prisma.interview.findMany({
      where: { applicationId },
      orderBy: { scheduledAt: 'asc' },
      take: MAX_INTERVIEWS_PER_APPLICATION,
    });
  }

  // ---- Helpers ------------------------------------------------------------

  private async assertNoConflict(
    tx: Prisma.TransactionClient,
    companyId: string,
    candidateId: string,
    assignee: string | null,
    scheduledAt: Date,
    durationMinutes: number,
    excludeInterviewId: string | null,
  ): Promise<void> {
    const newEnd = new Date(scheduledAt.getTime() + durationMinutes * 60_000);
    const exclude = excludeInterviewId
      ? Prisma.sql`AND i.id <> ${excludeInterviewId}::uuid`
      : Prisma.empty;
    const assigneeMatch = assignee
      ? Prisma.sql`OR (i.assigned_to IS NOT NULL AND i.assigned_to = ${assignee}::uuid)`
      : Prisma.empty;

    // FOR UPDATE below cannot lock rows that do not exist yet, so two bookings
    // into the same empty slot would both pass. Serialize on the candidate and
    // the assignee instead (sorted, so two transactions never wait on each
    // other in opposite order). Released at commit.
    const lockKeys = [`interview-slot:${companyId}:candidate:${candidateId}`];
    if (assignee) lockKeys.push(`interview-slot:${companyId}:assignee:${assignee}`);
    for (const key of lockKeys.sort()) {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))`;
    }

    // Company-scoped overlap for the same candidate OR the same assignee. Strict
    // inequalities → back-to-back slots (end == start) do NOT conflict. FOR
    // UPDATE locks the sibling rows (the capacity-check precedent).
    const conflicts = await tx.$queryRaw<{ id: string }[]>`
      SELECT i.id
      FROM interviews i
      JOIN job_applications a ON a.id = i.application_id
      JOIN jobs j ON j.id = a.job_id
      WHERE j.company_id = ${companyId}::uuid
        AND i.status = 'scheduled'
        ${exclude}
        AND (a.applicant_id = ${candidateId}::uuid ${assigneeMatch})
        AND i.scheduled_at < ${newEnd}
        AND (i.scheduled_at + (i.duration_minutes || ' minutes')::interval) > ${scheduledAt}
      FOR UPDATE`;
    if (conflicts.length > 0) throw new ConflictException('interview_conflict');
  }

  private async loadApplication(applicationId: string) {
    const app = await this.prisma.jobApplication.findUnique({
      where: { id: applicationId },
      select: {
        id: true,
        status: true,
        applicantId: true,
        job: { select: { id: true, companyId: true, roleTitle: true } },
      },
    });
    if (!app) throw new NotFoundException('application_not_found');
    return {
      id: app.id,
      status: app.status,
      applicantId: app.applicantId,
      jobId: app.job.id,
      companyId: app.job.companyId,
      roleTitle: app.job.roleTitle,
    };
  }

  private async assertLive(companyId: string) {
    const company = await this.prisma.company.findFirst({
      where: { id: companyId, deletedAt: null },
      select: { id: true },
    });
    if (!company) throw new NotFoundException('company_not_found');
  }
}

function isTerminal(status: string): boolean {
  return status === 'offered' || status === 'rejected';
}

function encodeCursor(ts: Date, id: string): string {
  return Buffer.from(`${ts.toISOString()}|${id}`).toString('base64url');
}
function decodeCursor(raw: string | undefined): { ts: string; id: string } | null {
  if (!raw) return null;
  const decoded = Buffer.from(raw, 'base64url').toString('utf8');
  const sep = decoded.lastIndexOf('|');
  if (sep === -1) throw new BadRequestException('Invalid cursor');
  const ts = decoded.slice(0, sep);
  const id = decoded.slice(sep + 1);
  if (!ts || !id) throw new BadRequestException('Invalid cursor');
  return { ts, id };
}
