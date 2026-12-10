import {
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { PrismaService } from '../../infra/db/prisma.service';
import { StorageService } from '../../infra/storage/storage.service';
import { withTransaction } from '../../infra/db/transaction.helper';
import { generateId } from '../../infra/db/id.helper';
import { assertRecruiter } from '../../domain/company-access';
import { assertCanPostInCommunity } from '../../domain/community/membership';
import { JobsService, RecruiterJobsService } from '../jobs';
import { ContentService } from '../content';
import { ProfileService } from '../profile';
import type { CreateJobBodyInput, UpdateJobInput } from '../jobs';
import { MembersService } from './members.service';
import { ApplicantListDto, PanelListDto, ShareJobDto } from './schemas/company.schema';

/**
 * Stage 8 (WS5–WS6) — recruiter orchestration. Every route asserts recruiter
 * (admin|moderator, §15.2) FIRST, then calls the authz-free jobs barrel. Owns
 * the hiring-contact membership rule + share-job projection; applicant scores
 * and résumés never cross into any public DTO.
 */
@Injectable()
export class RecruitingService {
  private readonly logger = new Logger(RecruitingService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly jobs: JobsService,
    private readonly recruiterJobs: RecruiterJobsService,
    private readonly members: MembersService,
    private readonly content: ContentService,
    private readonly profile: ProfileService,
  ) {}

  // ---- Job writes ---------------------------------------------------------

  async createJob(userId: string, companyId: string, body: CreateJobBodyInput) {
    await this.assertLive(companyId);
    await assertRecruiter(this.prisma, companyId, userId);
    await this.assertHiringContactMember(companyId, body.hiringContactId);
    return this.jobs.createJob({ ...body, companyId });
  }

  async updateJob(userId: string, companyId: string, jobId: string, patch: UpdateJobInput) {
    await assertRecruiter(this.prisma, companyId, userId);
    await this.assertJobInCompany(companyId, jobId);
    if (patch.hiringContactId !== undefined) {
      await this.assertHiringContactMember(companyId, patch.hiringContactId);
    }
    return this.jobs.updateJob(jobId, patch);
  }

  async setJobStatus(
    userId: string,
    companyId: string,
    jobId: string,
    to: 'active' | 'paused' | 'closed',
  ) {
    await assertRecruiter(this.prisma, companyId, userId);
    await this.assertJobInCompany(companyId, jobId);
    return this.jobs.setJobStatus(jobId, to);
  }

  async deleteJob(userId: string, companyId: string, jobId: string) {
    await assertRecruiter(this.prisma, companyId, userId);
    await this.assertJobInCompany(companyId, jobId);
    return this.jobs.deleteJob(jobId);
  }

  // ---- Panel reads --------------------------------------------------------

  async listPanel(userId: string, companyId: string, dto: PanelListDto) {
    await this.assertLive(companyId);
    await assertRecruiter(this.prisma, companyId, userId);
    return this.recruiterJobs.listJobsForPanel(companyId, dto);
  }

  async jobSummary(userId: string, companyId: string, jobId: string) {
    await assertRecruiter(this.prisma, companyId, userId);
    const job = await this.assertJobInCompany(companyId, jobId);
    const [counts, preview] = await Promise.all([
      this.recruiterJobs.applicantCounts(jobId),
      this.recruiterJobs.listApplicants(jobId, { status: 'all', limit: 3 }),
    ]);
    return {
      job: {
        jobId: job.id,
        roleTitle: job.roleTitle,
        status: job.status,
        urgency: job.urgency,
        postedAt: job.postedAt,
        createdAt: job.createdAt,
      },
      counts,
      applicants: preview.items,
    };
  }

  // ---- Applicants ---------------------------------------------------------

  async listApplicants(userId: string, companyId: string, jobId: string, dto: ApplicantListDto) {
    await assertRecruiter(this.prisma, companyId, userId);
    await this.assertJobInCompany(companyId, jobId);
    return this.recruiterJobs.listApplicants(jobId, dto);
  }

  async getApplicationDetail(userId: string, applicationId: string) {
    const core = await this.recruiterApplication(userId, applicationId);

    const [snapshot, resumeUrl, interviews, evidence] = await Promise.all([
      this.profile.getApplicantSnapshot(core.applicantId),
      this.resumeUrl(core.resumeMediaId, { applicationId, userId }),
      this.prisma.interview.findMany({
        where: { applicationId },
        orderBy: { scheduledAt: 'asc' },
      }),
      this.prisma.applicationEvidence.findUnique({
        where: { applicationId },
        select: { payload: true, payloadSha256: true, createdAt: true },
      }),
    ]);
    if (evidence) {
      // Audit trail of company access to the candidate's evidence (best effort:
      // a failed log write must not hide the application from the recruiter).
      await this.prisma.evidenceAccessLog
        .create({
          data: {
            id: generateId(),
            applicationId,
            viewerId: userId,
            companyId: core.job.companyId,
          },
        })
        .catch((err: unknown) => {
          this.logger.warn(`Evidence access log write failed for ${applicationId}: ${String(err)}`);
        });
    }

    return {
      applicationId: core.id,
      status: core.status,
      appliedAt: core.appliedAt,
      job: { jobId: core.job.id, roleTitle: core.job.roleTitle, companyId: core.job.companyId },
      profile: snapshot, // null ⇒ "Profile unavailable" (deleted account)
      resumeUrl, // null ⇒ "Resume not uploaded" (purged media)
      coverLetter: core.coverLetter,
      scores: {
        overall: core.matchScore,
        skill: core.skillMatchScore,
        portfolio: core.portfolioRelevanceScore,
        experienceLevel: core.experienceLevelScore,
        profileCompleteness: core.profileCompletenessScore,
      },
      interviews,
      // Frozen when the candidate applied; read-only (null for applications
      // made before evidence snapshots existed).
      evidence: evidence
        ? {
            ...(evidence.payload as object),
            sha256: evidence.payloadSha256,
            sharedAt: evidence.createdAt,
          }
        : null,
    };
  }

  async setApplicationStatus(userId: string, applicationId: string, to: string) {
    await this.recruiterApplication(userId, applicationId);
    return this.jobs.updateApplicationStatus(applicationId, to, userId);
  }

  // ---- Share job (WS5.4) --------------------------------------------------

  async shareJob(userId: string, companyId: string, jobId: string, dto: ShareJobDto) {
    await assertRecruiter(this.prisma, companyId, userId);
    const job = await this.assertJobInCompany(companyId, jobId);
    if (job.status !== 'active') throw new ConflictException('job_not_active');

    const communityIds = [...new Set(dto.communityIds ?? [])];

    // Feed post (author's own timeline, chosen audience).
    const feedPostId = await withTransaction(this.prisma, async (tx) =>
      this.content.createJobCard(tx, userId, jobId, companyId, dto.audience, null),
    );

    // One post per community that passes the posting-access check. Non-atomic
    // by design — per-community results reported to the caller.
    const communityResults: {
      communityId: string;
      ok: boolean;
      postId?: string;
      reason?: string;
    }[] = [];
    for (const communityId of communityIds) {
      try {
        await assertCanPostInCommunity(this.prisma, communityId, userId);
        const postId = await withTransaction(this.prisma, async (tx) =>
          this.content.createJobCard(tx, userId, jobId, companyId, 'everyone', communityId),
        );
        communityResults.push({ communityId, ok: true, postId });
      } catch (err: any) {
        communityResults.push({ communityId, ok: false, reason: err?.message ?? 'share_failed' });
      }
    }

    return { feedPostId, communities: communityResults };
  }

  // ---- Helpers ------------------------------------------------------------

  /**
   * The application for a recruiter of its company. Missing, on a removed job
   * or company, and "not your company" all answer the same 404, so the API
   * never confirms that an application id exists.
   */
  private async recruiterApplication(userId: string, applicationId: string) {
    const core = await this.recruiterJobs.getApplicationCore(applicationId);
    try {
      await assertRecruiter(this.prisma, core.job.companyId, userId);
    } catch (err) {
      if (err instanceof ForbiddenException) throw new NotFoundException('application_not_found');
      throw err;
    }
    return core;
  }

  private async assertLive(companyId: string) {
    const company = await this.prisma.company.findFirst({
      where: { id: companyId, deletedAt: null },
      select: { id: true },
    });
    if (!company) throw new NotFoundException('company_not_found');
  }

  /** Job must belong to :companyId — else 404 (never leak other companies' jobs). */
  private async assertJobInCompany(companyId: string, jobId: string) {
    const job = await this.prisma.job.findFirst({
      where: { id: jobId, companyId, deletedAt: null },
      select: {
        id: true,
        roleTitle: true,
        status: true,
        urgency: true,
        postedAt: true,
        createdAt: true,
      },
    });
    if (!job) throw new NotFoundException('job_not_found');
    return job;
  }

  private async assertHiringContactMember(companyId: string, hiringContactId: string) {
    const isMember = await this.members.isMember(companyId, hiringContactId);
    if (!isMember) throw new UnprocessableEntityException('hiring_contact_not_member');
  }

  private async resumeUrl(
    mediaId: string,
    audit: { applicationId: string; userId: string },
  ): Promise<string | null> {
    const media = await this.prisma.mediaAsset.findUnique({
      where: { id: mediaId },
      select: { storageKey: true },
    });
    if (!media) return null; // purged ⇒ "Resume not uploaded"
    // Every résumé link handed to a recruiter leaves a trace in the logs.
    this.logger.log(
      `Resume link issued: application ${audit.applicationId} to recruiter ${audit.userId}`,
    );
    return this.storage.generatePresignedGetUrl(media.storageKey, 300); // 5-min TTL, never CDN
  }
}
