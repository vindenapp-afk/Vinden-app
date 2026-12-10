import { Processor } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { Job } from 'bullmq';
import { QUEUES } from '../infra/queue/queues';
import { DomainEvent } from '../infra/events/event-envelope';
import { PrismaService } from '../infra/db/prisma.service';
import { IdempotentEventHandler } from '../infra/queue/idempotent-handler';
import { scoreApplication } from '../domain/ats/scoring';

/**
 * Stage 7 (WS7.2) — deterministic ATS scorer. Consumes `application.submitted`
 * off the (finally-registered) ATS queue, loads the stored inputs, calls the
 * pure `scoreApplication` lib, and writes the score breakdown. The UPDATE is
 * deterministic, so BullMQ may safely retry the whole calculation after a
 * process failure. Reads applicant profile tables directly (the documented
 * worker read-model exception, §1).
 */
@Processor(QUEUES.ATS, { concurrency: 5 })
export class AtsScoringWorker extends IdempotentEventHandler {
  private readonly logger = new Logger(AtsScoringWorker.name);

  get consumerName() {
    return 'ats-scoring';
  }

  constructor(private prisma: PrismaService) {
    super();
  }

  // Do not use the base class's pre-effect Redis marker. A retry is safe and
  // prevents a crash between that marker and the UPDATE from losing the score.
  async process(job: Job<DomainEvent>): Promise<void> {
    await this.handle(job.data);
  }

  async handle(event: DomainEvent): Promise<void> {
    if (event.type !== 'application.submitted') return;
    const applicationId = (event.payload as any)?.applicationId as string | undefined;
    if (!applicationId) return;

    const application = await this.prisma.jobApplication.findUnique({
      where: { id: applicationId },
      select: { id: true, jobId: true, applicantId: true },
    });
    // Application deleted between emit and consume — nothing to score.
    if (!application) {
      this.logger.debug(`Application ${applicationId} gone; skipping scoring`);
      return;
    }

    const [
      job,
      jobSkills,
      userSkills,
      resume,
      roleProfiles,
      portfolios,
      user,
      experienceCount,
      educationCount,
      socialLinkCount,
    ] = await Promise.all([
      this.prisma.job.findUnique({
        where: { id: application.jobId },
        select: { roleTitle: true },
      }),
      this.prisma.jobSkillRequired.findMany({
        where: { jobId: application.jobId },
        select: { skill: true },
      }),
      this.prisma.userSkill.findMany({
        where: { userId: application.applicantId },
        select: { skill: true },
      }),
      this.prisma.candidateResume.findUnique({
        where: { userId: application.applicantId },
        select: { keywords: true, resumeMediaId: true },
      }),
      this.prisma.roleProfile.findMany({
        where: { userId: application.applicantId },
        select: {
          primarySkill: true,
          industry: true,
          experienceLevel: true,
          data: true,
        },
      }),
      this.prisma.portfolio.findMany({
        where: {
          post: { authorId: application.applicantId, status: 'published', deletedAt: null },
        },
        select: {
          title: true,
          shortDescription: true,
          workType: true,
          project: { select: { category: true } },
        },
      }),
      this.prisma.user.findUnique({
        where: { id: application.applicantId },
        select: { headline: true, avatarUrl: true },
      }),
      this.prisma.userExperience.count({ where: { userId: application.applicantId } }),
      this.prisma.userEducation.count({ where: { userId: application.applicantId } }),
      this.prisma.userSocialLink.count({ where: { userId: application.applicantId } }),
    ]);

    if (!job) {
      this.logger.debug(`Job ${application.jobId} gone; skipping scoring`);
      return;
    }

    const scores = scoreApplication(
      {
        requiredSkills: jobSkills.map((s) => s.skill),
        roleTitle: job.roleTitle,
      },
      {
        skills: userSkills.map((s) => s.skill),
        resumeKeywords: ((resume?.keywords as string[]) ?? []).map(String),
        headline: user?.headline ?? null,
        roleProfiles: roleProfiles.map((rp) => ({
          jobTitle: (rp.data as any)?.job_title ?? null,
          primarySkill: rp.primarySkill,
          industry: rp.industry,
          experienceLevel: rp.experienceLevel,
        })),
        portfolios: portfolios.map((p) => ({
          title: p.title,
          shortDescription: p.shortDescription,
          workType: p.workType,
          projectCategory: p.project?.category ?? null,
        })),
        hasAvatar: !!user?.avatarUrl,
        hasResume: !!resume?.resumeMediaId,
        experienceCount,
        educationCount,
        socialLinkCount,
      },
    );

    await this.prisma.jobApplication.update({
      where: { id: application.id },
      data: {
        matchScore: scores.matchScore,
        skillMatchScore: scores.skillMatchScore,
        portfolioRelevanceScore: scores.portfolioRelevanceScore,
        experienceLevelScore: scores.experienceLevelScore,
        profileCompletenessScore: scores.profileCompletenessScore,
      },
    });
    this.logger.debug(`Scored application ${application.id}: match=${scores.matchScore}`);
  }
}
