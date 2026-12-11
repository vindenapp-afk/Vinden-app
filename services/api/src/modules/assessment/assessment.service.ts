import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../infra/db/prisma.service';
import { generateId } from '../../infra/db/id.helper';
import { EventDispatcher } from '../../infra/queue/event-dispatcher.service';
import { createDomainEvent } from '../../infra/events/event-factory';
import {
  AssessmentReport,
  buildAssessmentReport,
  candidateView,
  InterviewTurnInput,
  SandboxInput,
  InterviewEndReason,
} from '../../domain/assessment';

type Signal = { code?: string; message?: string };
const signals = (v: unknown): Signal[] => (Array.isArray(v) ? (v as Signal[]) : []);

/**
 * Builds the role-specific assessment report once a work's interview ends
 * (one report per submitted work), and serves the candidate's limited view.
 * The company view travels in the evidence snapshot taken at apply time.
 */
@Injectable()
export class AssessmentService {
  private readonly logger = new Logger(AssessmentService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly dispatcher: EventDispatcher,
  ) {}

  async buildForSession(sessionId: string): Promise<void> {
    const session = await this.prisma.aiInterviewSession.findUnique({
      where: { id: sessionId },
      include: { turns: { where: { status: 'evaluated' }, orderBy: { idx: 'asc' } } },
    });
    if (!session) return;
    const existing = await this.prisma.assessmentReport.findUnique({
      where: { postId: session.postId },
    });
    if (existing) return; // one report per submitted work

    const post = await this.prisma.post.findUnique({
      where: { id: session.postId },
      select: {
        workVerification: {
          select: {
            confidence: true,
            workScore: true,
            scoreComponents: true,
            strongSignals: true,
            weakSignals: true,
            stepOutputs: true,
            completedAt: true,
          },
        },
        workSubmission: { select: { commitSha: true } },
      },
    });
    const v = post?.workVerification;
    if (!v) return;
    const so = (v.stepOutputs ?? {}) as { complexity?: { reasons?: unknown } };
    const reasons = Array.isArray(so.complexity?.reasons)
      ? (so.complexity!.reasons as unknown[]).filter((r): r is string => typeof r === 'string')
      : [];

    const report = buildAssessmentReport({
      roleFamily: session.roleFamily,
      verification: {
        confidence: v.confidence,
        workScore: v.workScore,
        scoreComponents: (v.scoreComponents ?? null) as { ownership?: number } | null,
        strongSignals: signals(v.strongSignals),
        weakSignals: signals(v.weakSignals),
        complexityReasons: reasons,
        completedAt: v.completedAt,
      },
      turns: session.turns.map((t): InterviewTurnInput => ({
        idx: t.idx,
        question: t.question,
        focus: t.focus,
        answer: t.answer ?? '',
        evaluation: (t.evaluation ?? {}) as InterviewTurnInput['evaluation'],
      })),
      sandbox: await this.sandboxResult(session.postId),
      commitSha: post?.workSubmission?.commitSha ?? null,
      sessionId: session.id,
      interviewEnd: {
        reason: (session.endReason ?? null) as InterviewEndReason | null,
        answered: session.turns.filter((t) => t.status === 'evaluated').length,
        maxQuestions: session.maxQuestions,
      },
    });

    try {
      await this.prisma.assessmentReport.create({
        data: {
          id: generateId(),
          postId: session.postId,
          userId: session.userId,
          sessionId: session.id,
          commitSha: report.trace.commitSha,
          roleFamily: report.roleFamily,
          version: report.version,
          report: report as unknown as Prisma.InputJsonValue,
          roleFitScore: report.roleFit.score,
        },
      });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') return;
      throw e;
    }
    await this.dispatcher.emit(
      createDomainEvent('work.assessment.ready', 'post', session.postId, null, {
        postId: session.postId,
        targetUserId: session.userId,
        roleFit: report.roleFit.score,
      }),
    );
    this.logger.log(
      `assessment report built post=${session.postId} roleFit=${report.roleFit.score}`,
    );
  }

  /** The candidate's development view; owner only. */
  async candidateReport(userId: string, postId: string) {
    let row = await this.prisma.assessmentReport.findUnique({ where: { postId } });
    if (!row) {
      // The interview ended but no report exists (the completion hook failed,
      // or the session predates reports): build it now.
      const session = await this.prisma.aiInterviewSession.findUnique({
        where: { postId },
        select: { id: true, userId: true, status: true },
      });
      if (session && session.userId === userId && session.status !== 'in_progress') {
        await this.buildForSession(session.id);
        row = await this.prisma.assessmentReport.findUnique({ where: { postId } });
      }
    }
    if (!row || row.userId !== userId) throw new NotFoundException('Assessment report not found');
    return {
      ...candidateView(row.report as unknown as AssessmentReport),
      createdAt: row.createdAt,
    };
  }

  /** Latest finished sandbox run at the submitted commit, if the prototype ran. */
  protected async sandboxResult(postId: string): Promise<SandboxInput | null> {
    const submission = await this.prisma.workSubmission.findUnique({
      where: { postId },
      select: { commitSha: true },
    });
    if (!submission) return null;
    const run = await this.prisma.sandboxRun.findFirst({
      where: { postId, commitSha: submission.commitSha, status: 'completed' },
      orderBy: { createdAt: 'desc' },
    });
    if (!run) return null;
    return {
      buildOk: run.buildOk ?? false,
      testsPassed: run.testsPassed ?? 0,
      testsFailed: run.testsFailed ?? 0,
      timedOut: run.timedOut ?? false,
      logExcerpt: run.logExcerpt ?? '',
    };
  }
}
