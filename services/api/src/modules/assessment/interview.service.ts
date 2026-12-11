import { Inject, Injectable, Logger, NotFoundException, Optional } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import Redis from 'ioredis';
import { randomBytes } from 'node:crypto';
import { DomainException } from '../../common/exceptions/domain.exception';
import { HatchConfigService } from '../../infra/config/config.service';
import { PrismaService } from '../../infra/db/prisma.service';
import { generateId } from '../../infra/db/id.helper';
import { CACHE_REDIS } from '../../infra/redis/redis.provider';
import {
  buildInterviewEvidence,
  callInterviewSidecar,
  CallKind,
  assertInterviewConsent,
  estimateStart,
  Estimate,
  InterviewEndReason,
  InterviewEvidence,
  MAX_ANSWER_CHARS,
  planTurn,
  priceOf,
  total,
} from '../../domain/assessment';

export const ROLE_FAMILIES = [
  'backend',
  'frontend',
  'fullstack',
  'data_ml',
  'mobile',
  'devops',
] as const;
export type RoleFamily = (typeof ROLE_FAMILIES)[number];

/** Called when a session ends (M4 builds the assessment report). */
export const INTERVIEW_COMPLETION_HOOK = Symbol('INTERVIEW_COMPLETION_HOOK');
export type InterviewCompletionHook = (sessionId: string) => Promise<void>;

interface Usage {
  kind: CallKind;
  provider: string;
  units: number;
}
interface SidecarQuestion {
  text: string;
  focus: string;
}
interface StartResponse {
  question: SidecarQuestion;
  usage: Usage[];
}
interface TurnResponse {
  transcript: string;
  evaluation: Record<string, unknown>;
  next_question: SidecarQuestion | null;
  usage: Usage[];
}

const OPENING_TURN = -1; // ledger index of the opening question
const LOCK_MS = 60_000;

/**
 * AI interview engine (blueprint section 4) over the sidecar's text-mode
 * STT/LLM/TTS chain. Guarantees:
 * - one interview per submitted work, only after its verification completed;
 * - the budget is never exceeded by design: each step reserves an upper-bound
 *   estimate atomically before calling the sidecar and settles the actual after;
 * - resume: the session always shows the current unanswered question;
 * - idempotent answers: an evaluated turn is returned as stored, a failed
 *   evaluation retries as a new ledger attempt, never billing a step twice.
 */
@Injectable()
export class InterviewService {
  private readonly logger = new Logger(InterviewService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: HatchConfigService,
    @Inject(CACHE_REDIS) private readonly redis: Redis,
    @Optional()
    @Inject(INTERVIEW_COMPLETION_HOOK)
    private readonly onComplete?: InterviewCompletionHook,
  ) {}

  // ---- public API ---------------------------------------------------------

  async start(
    userId: string,
    postId: string,
    roleFamily: RoleFamily,
    consentPolicyVersion: string | null,
  ) {
    const evidence = await this.loadEvidence(userId, postId);
    let session = await this.prisma.aiInterviewSession.findUnique({ where: { postId } });
    if (!session) {
      // A new interview needs the current disclosure accepted; resuming does not.
      assertInterviewConsent(consentPolicyVersion);
      try {
        session = await this.prisma.aiInterviewSession.create({
          data: {
            id: generateId(),
            postId,
            userId,
            roleFamily,
            budgetPaise: this.config.get('INTERVIEW_BUDGET_PAISE'),
            maxQuestions: this.config.get('INTERVIEW_MAX_QUESTIONS'),
            maxDurationSec: this.config.get('INTERVIEW_MAX_DURATION_SEC'),
            consentPolicyVersion,
            consentedAt: consentPolicyVersion ? new Date() : null,
          },
        });
      } catch (e) {
        if (!(e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002')) throw e;
        session = await this.prisma.aiInterviewSession.findUniqueOrThrow({ where: { postId } });
      }
    }
    // A session whose opening question failed earlier retries it here.
    const opened = await this.prisma.aiInterviewTurn.count({ where: { sessionId: session.id } });
    if (opened === 0 && session.status === 'in_progress') {
      // Same lock as answers: two concurrent starts must not both open (and
      // bill) the session. The loser just shows the current state.
      await this.withSessionLock(session.id, () =>
        this.openSession(session.id, evidence, roleFamily),
      );
    }
    return this.view(userId, postId);
  }

  async view(userId: string, postId: string) {
    const session = await this.prisma.aiInterviewSession.findUnique({
      where: { postId },
      include: { turns: { orderBy: { idx: 'asc' } } },
    });
    if (!session || session.userId !== userId) throw new NotFoundException('Interview not found');
    const current = session.turns.find((t) => t.status !== 'evaluated') ?? null;
    return {
      id: session.id,
      postId: session.postId,
      status: session.status,
      roleFamily: session.roleFamily,
      maxQuestions: session.maxQuestions,
      asked: session.turns.length,
      current:
        session.status === 'in_progress' && current
          ? {
              idx: current.idx,
              question: current.question,
              focus: current.focus,
              answered: current.status === 'answered',
            }
          : null,
      history: session.turns
        .filter((t) => t.status === 'evaluated')
        .map((t) => ({ idx: t.idx, question: t.question, answer: t.answer })),
      budgetUsedPercent: Math.min(
        100,
        Math.round((100 * session.spentPaise) / session.budgetPaise),
      ),
      startedAt: session.startedAt,
      maxDurationSec: session.maxDurationSec,
      /** When the time limit is reached; the clock keeps running while away. */
      endsAt: new Date(session.startedAt.getTime() + session.maxDurationSec * 1000),
      completedAt: session.completedAt,
      endReason: session.endReason,
    };
  }

  async answer(userId: string, postId: string, idx: number, answerText: string) {
    const answer = answerText.trim();
    if (!answer) throw new DomainException('answer_required', 'Write an answer first.', 422);
    if (answer.length > MAX_ANSWER_CHARS) {
      throw new DomainException(
        'answer_too_long',
        `Answers are limited to ${MAX_ANSWER_CHARS} characters.`,
        422,
      );
    }
    const session = await this.prisma.aiInterviewSession.findUnique({ where: { postId } });
    if (!session || session.userId !== userId) throw new NotFoundException('Interview not found');
    const turn = await this.prisma.aiInterviewTurn.findUnique({
      where: { sessionId_idx: { sessionId: session.id, idx } },
    });
    if (!turn) throw new NotFoundException('Question not found');
    if (turn.status === 'evaluated' || session.status !== 'in_progress')
      return this.view(userId, postId);

    const ran = await this.withSessionLock(session.id, async () => {
      // First answer wins: a retry after a failed evaluation keeps the stored text.
      await this.prisma.aiInterviewTurn.updateMany({
        where: { sessionId: session.id, idx, status: 'asked' },
        data: { status: 'answered', answer, answeredAt: new Date() },
      });
      await this.evaluate(session.id, idx);
    });
    if (!ran) {
      throw new DomainException(
        'turn_in_progress',
        'Your previous answer is still being processed.',
        409,
      );
    }
    return this.view(userId, postId);
  }

  /** Run `fn` under the per-session Redis lock; false when another step holds it. */
  private async withSessionLock(sessionId: string, fn: () => Promise<void>): Promise<boolean> {
    const lockKey = `ai-interview:${sessionId}`;
    const lock = randomBytes(8).toString('hex');
    if ((await this.redis.set(lockKey, lock, 'PX', LOCK_MS, 'NX')) !== 'OK') return false;
    try {
      await fn();
      return true;
    } finally {
      if ((await this.redis.get(lockKey)) === lock) await this.redis.del(lockKey);
    }
  }

  // ---- steps --------------------------------------------------------------

  private async openSession(sessionId: string, evidence: InterviewEvidence, roleFamily: string) {
    const estimate = estimateStart(JSON.stringify(evidence).length);
    const attempt = await this.reserve(sessionId, OPENING_TURN, estimate);
    if (attempt === null) {
      await this.finish(sessionId, 'budget_exhausted', 'budget');
      return;
    }
    let res: StartResponse;
    try {
      res = await callInterviewSidecar<StartResponse>(...this.sidecar(), '/v1/interview/start', {
        evidence,
        role_family: roleFamily,
      });
    } catch (e) {
      await this.release(sessionId, OPENING_TURN, attempt, estimate);
      throw e;
    }
    try {
      await this.prisma.$transaction(async (tx) => {
        await this.settle(tx, sessionId, OPENING_TURN, attempt, estimate, res.usage);
        await tx.aiInterviewTurn.create({
          data: { sessionId, idx: 0, question: res.question.text, focus: res.question.focus },
        });
      });
    } catch (e) {
      // The settle rolled back with the write: give the reservation back.
      await this.release(sessionId, OPENING_TURN, attempt, estimate);
      throw e;
    }
  }

  private async evaluate(sessionId: string, idx: number) {
    const session = await this.prisma.aiInterviewSession.findUniqueOrThrow({
      where: { id: sessionId },
      include: { turns: { orderBy: { idx: 'asc' } } },
    });
    const turn = session.turns.find((t) => t.idx === idx);
    if (!turn || turn.status !== 'answered' || !turn.answer) return;
    const evidence = await this.evidenceForSession(session.userId, session.postId);
    const history = session.turns
      .filter((t) => t.status === 'evaluated')
      .map((t) => ({ question: t.question, answer: t.answer ?? '' }));
    const contextChars =
      JSON.stringify(evidence).length + JSON.stringify(history).length + turn.question.length;
    const elapsedSec = (Date.now() - session.startedAt.getTime()) / 1000;
    // Question cap or time cap reached: this is the last question by design.
    // The time cap counts from the start and keeps running while the
    // candidate is away (owner decision #6, option A).
    const questionCap = idx + 1 >= session.maxQuestions;
    const timeUp = elapsedSec >= session.maxDurationSec;
    const isLast = questionCap || timeUp;
    const plan = planTurn({
      budget: session.budgetPaise,
      spent: session.spentPaise,
      reserved: session.reservedPaise,
      answer: turn.answer,
      contextChars,
      isLast,
    });
    if (plan.kind === 'exhausted') {
      await this.finish(sessionId, 'budget_exhausted', 'budget');
      return;
    }
    const attempt = await this.reserve(sessionId, idx, plan.estimate);
    if (attempt === null) {
      await this.finish(sessionId, 'budget_exhausted', 'budget');
      return;
    }
    let res: TurnResponse;
    try {
      res = await callInterviewSidecar<TurnResponse>(...this.sidecar(), '/v1/interview/turn', {
        evidence,
        role_family: session.roleFamily,
        history,
        question: { text: turn.question, focus: turn.focus },
        answer_text: turn.answer,
        want_next: plan.wantNext,
      });
    } catch (e) {
      await this.release(sessionId, idx, attempt, plan.estimate);
      throw e;
    }
    const next = plan.wantNext ? res.next_question : null;
    try {
      await this.recordTurn(sessionId, idx, attempt, plan.estimate, res, next);
    } catch (e) {
      // The settle rolled back with the write: give the reservation back.
      await this.release(sessionId, idx, attempt, plan.estimate);
      throw e;
    }
    // No next question: the planned end (caps, or the interviewer had no more to
    // ask) is `completed`; ending early because of the budget is `budget_exhausted`.
    if (!next) {
      const reason: InterviewEndReason = questionCap
        ? 'question_limit'
        : timeUp
          ? 'time_limit'
          : plan.wantNext
            ? 'interviewer_done'
            : 'budget';
      await this.finish(
        sessionId,
        isLast || plan.wantNext ? 'completed' : 'budget_exhausted',
        reason,
      );
    }
  }

  private async recordTurn(
    sessionId: string,
    idx: number,
    attempt: number,
    estimate: Estimate,
    res: TurnResponse,
    next: TurnResponse['next_question'] | null,
  ) {
    await this.prisma.$transaction(async (tx) => {
      await this.settle(tx, sessionId, idx, attempt, estimate, res.usage);
      await tx.aiInterviewTurn.update({
        where: { sessionId_idx: { sessionId, idx } },
        data: {
          status: 'evaluated',
          evaluation: { ...res.evaluation, transcript: res.transcript } as Prisma.InputJsonValue,
          evaluatedAt: new Date(),
        },
      });
      if (next) {
        await tx.aiInterviewTurn.create({
          data: { sessionId, idx: idx + 1, question: next.text, focus: next.focus },
        });
      }
      await tx.aiInterviewSession.update({
        where: { id: sessionId },
        data: { lastActivityAt: new Date() },
      });
    });
  }

  // ---- budget ledger --------------------------------------------------------

  /**
   * Atomically reserve the estimate; null when it does not fit the budget.
   * Writes one ledger row per call kind under a fresh attempt number.
   */
  private async reserve(
    sessionId: string,
    turnIdx: number,
    estimate: Estimate,
  ): Promise<number | null> {
    const amount = total(estimate);
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.$executeRaw`
        UPDATE ai_interview_sessions
           SET reserved_paise = reserved_paise + ${amount}
         WHERE id = ${sessionId}::uuid
           AND status = 'in_progress'
           AND spent_paise + reserved_paise + ${amount} <= budget_paise`;
      if (updated !== 1) return null;
      const prev = await tx.aiProviderCall.aggregate({
        where: { sessionId, turnIdx },
        _max: { attempt: true },
      });
      const attempt = (prev._max.attempt ?? 0) + 1;
      await tx.aiProviderCall.createMany({
        data: (Object.entries(estimate) as [CallKind, number][]).map(([kind, paise]) => ({
          id: generateId(),
          sessionId,
          turnIdx,
          kind,
          provider: 'pending',
          attempt,
          estimatedPaise: paise,
        })),
      });
      return attempt;
    });
  }

  /** The call failed: give the reservation back and mark the attempt failed. */
  private async release(sessionId: string, turnIdx: number, attempt: number, estimate: Estimate) {
    await this.prisma.$transaction([
      this.prisma.$executeRaw`
        UPDATE ai_interview_sessions SET reserved_paise = reserved_paise - ${total(estimate)}
         WHERE id = ${sessionId}::uuid`,
      this.prisma.aiProviderCall.updateMany({
        where: { sessionId, turnIdx, attempt },
        data: { status: 'failed', actualPaise: 0, settledAt: new Date() },
      }),
    ]);
  }

  /** Convert the reservation into the actual, priced from the reported usage. */
  private async settle(
    tx: Prisma.TransactionClient,
    sessionId: string,
    turnIdx: number,
    attempt: number,
    estimate: Estimate,
    usage: Usage[],
  ) {
    let actual = 0;
    for (const u of usage) {
      const paise = priceOf(u.kind, u.provider, u.units);
      actual += paise;
      const updated = await tx.aiProviderCall.updateMany({
        where: { sessionId, turnIdx, attempt, kind: u.kind },
        data: {
          provider: u.provider.slice(0, 40),
          units: u.units,
          actualPaise: paise,
          status: 'settled',
          settledAt: new Date(),
        },
      });
      if (updated.count === 0) {
        // A call the estimate did not foresee: still on the ledger.
        await tx.aiProviderCall.create({
          data: {
            id: generateId(),
            sessionId,
            turnIdx,
            kind: u.kind,
            provider: u.provider.slice(0, 40),
            attempt,
            units: u.units,
            estimatedPaise: 0,
            actualPaise: paise,
            status: 'settled',
            settledAt: new Date(),
          },
        });
      }
    }
    // Reserved kinds that did not run (e.g. no next question) settle at zero.
    await tx.aiProviderCall.updateMany({
      where: { sessionId, turnIdx, attempt, status: 'reserved' },
      data: { actualPaise: 0, status: 'settled', settledAt: new Date() },
    });
    const reserved = total(estimate);
    if (actual > reserved) {
      this.logger.warn(
        `interview ${sessionId} step ${turnIdx}: actual ${actual} paise exceeded estimate ${reserved}`,
      );
    }
    await tx.$executeRaw`
      UPDATE ai_interview_sessions
         SET reserved_paise = reserved_paise - ${reserved}, spent_paise = spent_paise + ${actual}
       WHERE id = ${sessionId}::uuid`;
  }

  private async finish(
    sessionId: string,
    status: 'completed' | 'budget_exhausted',
    endReason: InterviewEndReason,
  ) {
    const updated = await this.prisma.aiInterviewSession.updateMany({
      where: { id: sessionId, status: 'in_progress' },
      data: { status, endReason, completedAt: new Date(), lastActivityAt: new Date() },
    });
    if (updated.count === 1 && this.onComplete) {
      await this.onComplete(sessionId).catch((e) =>
        this.logger.error(
          `assessment for interview ${sessionId} failed: ${e instanceof Error ? e.message : e}`,
        ),
      );
    }
  }

  // ---- evidence -------------------------------------------------------------

  /** Own work, submitted from GitHub, verification completed. */
  private async loadEvidence(userId: string, postId: string): Promise<InterviewEvidence> {
    const post = await this.prisma.post.findFirst({
      where: { id: postId, postType: 'work', deletedAt: null },
      select: {
        authorId: true,
        portfolio: { select: { title: true, shortDescription: true } },
        workSubmission: { select: { repoFullName: true, commitSha: true } },
        workVerification: { select: { status: true, stepOutputs: true } },
      },
    });
    if (!post || post.authorId !== userId || !post.portfolio)
      throw new NotFoundException('Work not found');
    if (!post.workSubmission) {
      throw new DomainException(
        'interview_needs_submission',
        'Interviews are for projects submitted from GitHub.',
        422,
      );
    }
    if (post.workVerification?.status !== 'completed') {
      throw new DomainException(
        'interview_needs_verification',
        'The interview opens once the project is verified.',
        409,
      );
    }
    const skills = await this.prisma.workSkill.findMany({
      where: { postId },
      select: { skill: true },
    });
    return buildInterviewEvidence({
      title: post.portfolio.title,
      summary: post.portfolio.shortDescription,
      skills: skills.map((s) => s.skill),
      submission: post.workSubmission,
      stepOutputs: post.workVerification.stepOutputs,
    });
  }

  private evidenceForSession(userId: string, postId: string) {
    return this.loadEvidence(userId, postId);
  }

  private sidecar(): [string, string] {
    return [this.config.get('AI_SERVICE_URL'), this.config.get('AI_SERVICE_TOKEN')];
  }
}
