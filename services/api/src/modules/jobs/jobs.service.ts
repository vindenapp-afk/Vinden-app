import {
  ConflictException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { PrismaService } from '../../infra/db/prisma.service';
import { withTransaction } from '../../infra/db/transaction.helper';
import { EventDispatcher } from '../../infra/queue/event-dispatcher.service';
import { createDomainEvent } from '../../infra/events/event-factory';
import { generateId } from '../../infra/db/id.helper';
import { DiscoveryService } from './discovery.service';
import {
  createJobSchema,
  CreateJobInput,
  ReportJobDto,
  updateJobSchema,
  UpdateJobInput,
} from './schemas/job.schema';

// Forward pipeline rank (rejected is reachable from any non-terminal state).
const APPLICATION_RANK: Record<string, number> = {
  applied: 0,
  under_review: 1,
  shortlisted: 2,
  interview: 3,
  offered: 4,
};
const TERMINAL_STATUSES = new Set(['offered', 'rejected']);

// Legal setJobStatus moves (source status → allowed targets).
const JOB_STATUS_MOVES: Record<string, string[]> = {
  draft: ['active'],
  active: ['paused', 'closed'],
  paused: ['active', 'closed'],
  closed: [],
};

/**
 * Stage 7 (WS3) — module-owned job writes. `createJob` is barrel-only (no
 * controller route in Stage 7): seed + tests call it now, Stage 8's
 * `POST /companies/:id/jobs` will call it through the barrel. It owns ALL job
 * validation so the rules exist exactly once (salary, ≤20/≥1 skills, ≤5
 * locations). Report delegates to discovery (which owns visibility gating).
 */
@Injectable()
export class JobsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly dispatcher: EventDispatcher,
    private readonly discovery: DiscoveryService,
  ) {}

  /** Barrel entrypoint. Returns the created job id. */
  async createJob(input: CreateJobInput): Promise<{ id: string; status: string }> {
    const dto = createJobSchema.parse(input);

    const company = await this.prisma.company.findFirst({
      where: { id: dto.companyId, deletedAt: null },
      select: { id: true, name: true },
    });
    if (!company) throw new UnprocessableEntityException('company_not_found');

    const contact = await this.prisma.user.findFirst({
      where: { id: dto.hiringContactId, deletedAt: null },
      select: { id: true },
    });
    if (!contact) throw new UnprocessableEntityException('hiring_contact_not_found');

    const skills = dedupe(dto.skills.map((s) => s.trim().toLowerCase()));
    const locations = dedupe((dto.locations ?? []).map((l) => l.trim()));
    const active = dto.status === 'active';
    const jobId = generateId();

    await withTransaction(this.prisma, async (tx) => {
      await tx.job.create({
        data: {
          id: jobId,
          companyId: dto.companyId,
          roleTitle: dto.roleTitle,
          employmentType: dto.employmentType,
          workMode: dto.workMode,
          salaryMin: dto.salaryMin ?? null,
          salaryMax: dto.salaryMax ?? null,
          salaryCurrency: dto.salaryCurrency,
          salaryPeriod: dto.salaryPeriod,
          visaSponsorship: dto.visaSponsorship,
          description: dto.description ?? null,
          urgency: dto.urgency,
          hiringContactId: dto.hiringContactId,
          status: dto.status,
          postedAt: active ? new Date() : null,
        },
      });
      if (skills.length > 0) {
        await tx.jobSkillRequired.createMany({
          data: skills.map((s) => ({ jobId, skill: s })),
        });
      }
      if (locations.length > 0) {
        await tx.jobLocation.createMany({
          data: locations.map((l) => ({ jobId, location: l })),
        });
      }
    });

    if (active) {
      await this.dispatcher.emit(
        createDomainEvent('job.published', 'job', jobId, dto.hiringContactId, {
          jobId,
          companyId: dto.companyId,
          roleTitle: dto.roleTitle,
        }),
      );
    }
    return { id: jobId, status: dto.status };
  }

  /**
   * Stage 8 (WS5.1) — edit a job. Same validation core as create; computes
   * changedFields by diffing against the stored row (an empty-diff edit notifies
   * no one). Never resets posted_at. Authz-free — the company module asserts
   * recruiter + job-ownership + hiring-contact membership first.
   */
  async updateJob(jobId: string, patch: UpdateJobInput) {
    const dto = updateJobSchema.parse(patch);
    const job = await this.prisma.job.findFirst({
      where: { id: jobId, deletedAt: null },
      include: { skills: { select: { skill: true } }, locations: { select: { location: true } } },
    });
    if (!job) throw new NotFoundException('job_not_found');

    // Merged salary refine (one provided, one existing).
    const mergedMin = dto.salaryMin !== undefined ? dto.salaryMin : job.salaryMin;
    const mergedMax = dto.salaryMax !== undefined ? dto.salaryMax : job.salaryMax;
    if (mergedMin != null && mergedMax != null && mergedMin > mergedMax) {
      throw new UnprocessableEntityException('salary_range_invalid');
    }

    if (dto.hiringContactId !== undefined) {
      const contact = await this.prisma.user.findFirst({
        where: { id: dto.hiringContactId, deletedAt: null },
        select: { id: true },
      });
      if (!contact) throw new UnprocessableEntityException('hiring_contact_not_found');
    }

    const changedFields: string[] = [];
    const data: Record<string, unknown> = {};
    const scalars: [keyof UpdateJobInput, string][] = [
      ['roleTitle', 'roleTitle'],
      ['employmentType', 'employmentType'],
      ['workMode', 'workMode'],
      ['visaSponsorship', 'visaSponsorship'],
      ['urgency', 'urgency'],
      ['hiringContactId', 'hiringContactId'],
      ['description', 'description'],
    ];
    for (const [field, col] of scalars) {
      if (dto[field] !== undefined && (dto[field] ?? null) !== ((job as any)[col] ?? null)) {
        data[col] = dto[field] ?? null;
        changedFields.push(field);
      }
    }
    // Salary block collapses to one changedField.
    let salaryChanged = false;
    for (const [field, col] of [
      ['salaryMin', 'salaryMin'],
      ['salaryMax', 'salaryMax'],
      ['salaryCurrency', 'salaryCurrency'],
      ['salaryPeriod', 'salaryPeriod'],
    ] as [keyof UpdateJobInput, string][]) {
      if (dto[field] !== undefined && (dto[field] ?? null) !== ((job as any)[col] ?? null)) {
        data[col] = dto[field] ?? null;
        salaryChanged = true;
      }
    }
    if (salaryChanged) changedFields.push('salary');

    const newSkills =
      dto.skills !== undefined ? dedupe(dto.skills.map((s) => s.trim().toLowerCase())) : undefined;
    const skillsChanged =
      newSkills !== undefined &&
      !sameSet(
        newSkills,
        job.skills.map((s) => s.skill),
      );
    const newLocations =
      dto.locations !== undefined ? dedupe(dto.locations.map((l) => l.trim())) : undefined;
    const locationsChanged =
      newLocations !== undefined &&
      !sameSet(
        newLocations,
        job.locations.map((l) => l.location),
      );
    if (skillsChanged) changedFields.push('skills');
    if (locationsChanged) changedFields.push('locations');

    await withTransaction(this.prisma, async (tx) => {
      if (Object.keys(data).length > 0) {
        await tx.job.update({ where: { id: jobId }, data });
      }
      if (skillsChanged && newSkills) {
        await tx.jobSkillRequired.deleteMany({ where: { jobId } });
        if (newSkills.length > 0) {
          await tx.jobSkillRequired.createMany({
            data: newSkills.map((skill) => ({ jobId, skill })),
          });
        }
      }
      if (locationsChanged && newLocations) {
        await tx.jobLocation.deleteMany({ where: { jobId } });
        if (newLocations.length > 0) {
          await tx.jobLocation.createMany({
            data: newLocations.map((location) => ({ jobId, location })),
          });
        }
      }
    });

    await this.dispatcher.emit(
      createDomainEvent('job.updated', 'job', jobId, job.hiringContactId, {
        jobId,
        companyId: job.companyId,
        roleTitle: dto.roleTitle ?? job.roleTitle,
        changedFields,
      }),
    );
    return { id: jobId, changedFields };
  }

  /**
   * WS5.1 — status machine. draft→active publishes (posted_at set once, emits
   * job.published); active↔paused and →closed emit job.status_changed. Closed is
   * terminal. Illegal move ⇒ 409.
   */
  async setJobStatus(jobId: string, to: 'active' | 'paused' | 'closed') {
    const job = await this.prisma.job.findFirst({
      where: { id: jobId, deletedAt: null },
      select: {
        id: true,
        status: true,
        companyId: true,
        roleTitle: true,
        postedAt: true,
        hiringContactId: true,
      },
    });
    if (!job) throw new NotFoundException('job_not_found');

    const from = job.status;
    if (!(JOB_STATUS_MOVES[from] ?? []).includes(to)) {
      throw new ConflictException('illegal_status_change');
    }

    if (from === 'draft' && to === 'active') {
      // Publish: set posted_at once, announce.
      await this.prisma.job.update({
        where: { id: jobId },
        data: { status: 'active', postedAt: job.postedAt ?? new Date() },
      });
      await this.dispatcher.emit(
        createDomainEvent('job.published', 'job', jobId, job.hiringContactId, {
          jobId,
          companyId: job.companyId,
          roleTitle: job.roleTitle,
        }),
      );
      return { id: jobId, status: 'active' };
    }

    // Pause / resume / close — posted_at untouched (pausing isn't reposting).
    await this.prisma.job.update({ where: { id: jobId }, data: { status: to } });
    await this.dispatcher.emit(
      createDomainEvent('job.status_changed', 'job', jobId, job.hiringContactId, {
        jobId,
        companyId: job.companyId,
        roleTitle: job.roleTitle,
        from,
        to,
      }),
    );
    return { id: jobId, status: to };
  }

  /** WS5.1 — soft-delete a job (idempotent). Notifies applicants + drops FTS doc. */
  async deleteJob(jobId: string) {
    const job = await this.prisma.job.findUnique({
      where: { id: jobId },
      select: {
        id: true,
        deletedAt: true,
        companyId: true,
        roleTitle: true,
        hiringContactId: true,
      },
    });
    if (!job) throw new NotFoundException('job_not_found');
    if (job.deletedAt) return { id: jobId, deleted: true }; // idempotent no-op

    await this.prisma.job.update({ where: { id: jobId }, data: { deletedAt: new Date() } });
    await this.dispatcher.emit(
      createDomainEvent('job.deleted', 'job', jobId, job.hiringContactId, {
        jobId,
        companyId: job.companyId,
        roleTitle: job.roleTitle,
      }),
    );
    return { id: jobId, deleted: true };
  }

  /**
   * WS6.2 — advance an application through the pipeline. Forward moves (any
   * number of steps) or → rejected; terminal states (offered/rejected) locked;
   * same-status is an idempotent no-op. Emits application.status_changed →
   * applicant notified. Authz-free.
   */
  async updateApplicationStatus(applicationId: string, to: string, actorId: string) {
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

    const from = app.status;
    if (from === to) {
      return { id: applicationId, status: to, changed: false }; // idempotent
    }
    assertLegalTransition(from, to);

    await this.prisma.jobApplication.update({
      where: { id: applicationId },
      data: { status: to as any },
    });
    await this.dispatcher.emit(
      createDomainEvent('application.status_changed', 'job', app.job.id, actorId, {
        applicationId,
        jobId: app.job.id,
        roleTitle: app.job.roleTitle,
        companyId: app.job.companyId,
        from,
        to,
        targetUserId: app.applicantId,
      }),
    );
    return { id: applicationId, status: to, changed: true };
  }

  /** WS3.3 — report a visible job (delegates to discovery for the visibility gate). */
  async report(userId: string, jobId: string, dto: ReportJobDto) {
    return this.discovery.report(userId, jobId, dto);
  }
}

/** Throws 409 illegal_transition if `to` isn't a legal move from `from`. */
export function assertLegalTransition(from: string, to: string): void {
  if (TERMINAL_STATUSES.has(from)) throw new ConflictException('illegal_transition');
  if (to === 'rejected') return; // reject from any non-terminal
  const fromRank = APPLICATION_RANK[from];
  const toRank = APPLICATION_RANK[to];
  if (fromRank === undefined || toRank === undefined || toRank <= fromRank) {
    throw new ConflictException('illegal_transition');
  }
}

function sameSet(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  const setB = new Set(b);
  return a.every((x) => setB.has(x));
}

function dedupe(values: string[]): string[] {
  return [...new Set(values.filter((v) => v.length > 0))];
}
