import { Injectable, NotFoundException } from '@nestjs/common';
import { WorkVerification } from '@prisma/client';
import { PrismaService } from '../../infra/db/prisma.service';
import { EventDispatcher } from '../../infra/queue/event-dispatcher.service';
import { createDomainEvent } from '../../infra/events/event-factory';
import { DomainException } from '../../common/exceptions/domain.exception';
import { VERIFIED_THRESHOLD } from '../../domain/verification/constants';
import { computeSkillEvidence, SkillScoreEntry } from '../../domain/verification/skills';
import { buildImprovementSuggestions } from '../../domain/verification/suggestions';
import { Signal } from '../../domain/verification/scoring';
import {
  claimVerificationRun,
  selectVerificationSource,
  SourceLinks,
  startVerificationRun,
  VerificationSource,
} from '../../domain/verification/source';
import { isVerificationFinal } from '../../domain/verification/submission-lock';
import { loadVisibleWorkOr404 } from '../works';

export type { VerificationSource };

/**
 * Vinden V1 (WS3) — verification bounded context. Owns `work_verifications`
 * writes; reads posts/portfolios/media via Prisma directly (module-internal
 * read pattern, as jobs/works do) but never writes content-owned tables.
 * Triggers: the owner presses Verify (manual), plus auto-verify on
 * `work.published` (VerificationWorker path — flips the original §0-14 cut).
 */
@Injectable()
export class VerificationService {
  constructor(
    private prisma: PrismaService,
    private dispatcher: EventDispatcher,
  ) {}

  /**
   * POST /works/:id/verification — owner-only. Source selection per §0-10:
   * `portfolio.githubUrl` wins, then `mediumUrl`, then `dribbbleUrl` (only
   * when paired with a profile link), then `docsUrl`; else terminal `unverifiable`
   * + 422. Re-verify allowed from any terminal status; 409 while processing
   * (§0-12).
   */
  async requestVerification(userId: string, postId: string) {
    const post = await this.prisma.post.findFirst({
      where: {
        id: postId,
        postType: 'work',
        deletedAt: null,
        // `pending_verification` is the re-try state: a work that failed the
        // gate is exactly the one whose owner most needs this button.
        status: { in: ['published', 'pending_verification'] },
      },
      select: {
        authorId: true,
        portfolio: {
          select: {
            githubUrl: true,
            docsUrl: true,
            mediumUrl: true,
            dribbbleUrl: true,
            dribbbleProfileUrl: true,
          },
        },
      },
    });
    if (!post || !post.portfolio) throw new NotFoundException('Work not found');
    if (post.authorId !== userId) {
      throw new DomainException('not_work_owner', 'Only the work owner can verify it', 403);
    }

    const existing = await this.prisma.workVerification.findUnique({ where: { postId } });
    if (existing?.status === 'processing') {
      throw new DomainException(
        'verification_in_progress',
        'A verification is already running for this work',
        409,
      );
    }
    const submission = await this.prisma.workSubmission.findUnique({
      where: { postId },
      select: { commitSha: true },
    });
    if (submission && isVerificationFinal(existing?.status)) {
      throw new DomainException(
        'project_already_verified',
        `This project was verified once at commit ${submission.commitSha.slice(0, 7)}. Create a new work to verify a newer commit.`,
        409,
      );
    }

    const source = await this.selectSource(postId, {
      githubUrl: post.portfolio.githubUrl,
      docsUrl: post.portfolio.docsUrl,
      mediumUrl: post.portfolio.mediumUrl,
      dribbbleUrl: post.portfolio.dribbbleUrl,
      dribbbleProfileUrl: post.portfolio.dribbbleProfileUrl,
    });
    if (!source) {
      await this.upsertTerminal(postId, 'unverifiable', 'no_verifiable_source');
      throw new DomainException(
        'no_verifiable_source',
        'Add a GitHub project, a Medium article, a Dribbble shot (with your profile link) or a Google Docs/Slides link to verify this work',
        422,
      );
    }

    // Row + outbox record in one transaction (see VerificationWorker.autoRequest).
    const requested = createDomainEvent('work.verification.requested', 'post', postId, userId, {
      postId,
      authorId: post.authorId,
    });
    const row = await this.prisma.$transaction(async (tx) => {
      // Re-check under a per-work lock: the checks above ran outside it.
      const blocked = await claimVerificationRun(tx, postId);
      if (blocked === 'in_progress') {
        throw new DomainException(
          'verification_in_progress',
          'A verification is already running for this work',
          409,
        );
      }
      if (blocked === 'already_verified') {
        throw new DomainException(
          'project_already_verified',
          'This project was already verified at its submitted commit. Create a new work to verify a newer commit.',
          409,
        );
      }
      const started = await startVerificationRun(tx, postId, source);
      await this.dispatcher.record(tx, requested);
      return started;
    });
    await this.dispatcher.emit(requested);

    return {
      postId: row.postId,
      status: row.status,
      sourceType: row.sourceType,
      sourceRef: row.sourceRef,
      requestedAt: row.requestedAt.toISOString(),
    };
  }

  /**
   * GET /works/:id/verification — visibility via `work-access.helper` (any
   * failure collapses to 404). Public sees the §0-16 subset; the owner sees
   * everything + improvement suggestions + skill suggestions.
   */
  async getVerification(viewerId: string, postId: string) {
    const { authorId, status: postStatus } = await loadVisibleWorkOr404(
      this.prisma,
      viewerId,
      postId,
    );

    const row = await this.prisma.workVerification.findUnique({ where: { postId } });
    if (!row) {
      // A work the author just submitted has no row until the worker picks it
      // up. Report the gate honestly instead of 404-ing their own work.
      if (viewerId === authorId && postStatus === 'pending_verification') {
        return {
          postId,
          status: 'processing' as const,
          verified: false,
          published: false,
          generatedAt: null,
          stale: false,
          reportVersion: null,
        };
      }
      throw new NotFoundException('No verification report for this work');
    }

    const isOwner = viewerId === authorId;
    const verified = row.status === 'completed' && (row.confidence ?? 0) >= VERIFIED_THRESHOLD;

    // Stale: the work's CURRENT source differs from the one snapshotted at
    // verify time (githubUrl/docsUrl edited — Appendix B).
    const portfolio = await this.prisma.portfolio.findUnique({
      where: { postId },
      select: {
        githubUrl: true,
        docsUrl: true,
        mediumUrl: true,
        dribbbleUrl: true,
        dribbbleProfileUrl: true,
      },
    });
    const currentSource = await this.selectSource(postId, {
      githubUrl: portfolio?.githubUrl ?? null,
      docsUrl: portfolio?.docsUrl ?? null,
      mediumUrl: portfolio?.mediumUrl ?? null,
      dribbbleUrl: portfolio?.dribbbleUrl ?? null,
      dribbbleProfileUrl: portfolio?.dribbbleProfileUrl ?? null,
    });
    // A report from a retired file source (PDF/PPTX) is not stale merely
    // because files are no longer selected; it is stale once a new source exists.
    const retiredFile = row.sourceType === 'pdf' || row.sourceType === 'pptx';
    const stale =
      row.sourceRef !== null &&
      (currentSource ? currentSource.ref !== row.sourceRef : !retiredFile);

    const base = {
      postId: row.postId,
      status: row.status,
      verified,
      // The consequence of the gate, stated separately from the score: a work
      // is only public once it is `published`, which only a passing run does.
      published: postStatus === 'published',
      generatedAt: row.completedAt?.toISOString() ?? null,
      stale,
      reportVersion: row.reportVersion,
    };

    // §0-16: a completed-but-unverified report shows the public NO numbers —
    // indistinguishable from "never verified".
    if (!isOwner && !verified) return base;

    const declared = await this.prisma.workSkill.findMany({
      where: { postId },
      select: { skill: true },
      orderBy: { skill: 'asc' },
    });
    const evidence = computeSkillEvidence(
      declared.map((s) => s.skill),
      row.detectedSkills,
      (row.skillScores as unknown as SkillScoreEntry[]) ?? [],
    );

    const scored = {
      ...base,
      confidence: row.confidence,
      workScore: row.workScore,
      scoreComponents: row.scoreComponents,
      strongSignals: (row.strongSignals as unknown as Signal[]) ?? [],
      skills: evidence.skills,
    };
    if (!isOwner) return scored;

    const weakSignals = (row.weakSignals as unknown as Signal[]) ?? [];
    const concerns = (row.concerns as unknown as Signal[]) ?? [];
    return {
      ...scored,
      sourceType: row.sourceType,
      sourceRef: row.sourceRef,
      weakSignals,
      concerns,
      failureReason: row.failureReason,
      stepOutputs: row.stepOutputs,
      improvementSuggestions:
        row.status === 'completed' && !verified
          ? buildImprovementSuggestions(weakSignals, concerns)
          : [],
      suggestedSkills: evidence.suggestedSkills,
    };
  }

  /**
   * Work-card hydration embed (WS5, barrel-exported): postId → compact
   * verification chip, populated ONLY when verified (§0-16) — a weak attempt
   * renders identically to no report at all on public surfaces.
   */
  async getVerificationEmbed(
    postIds: string[],
  ): Promise<Record<string, { confidence: number; workScore: number } | null>> {
    const out: Record<string, { confidence: number; workScore: number } | null> = {};
    for (const id of postIds) out[id] = null;
    if (postIds.length === 0) return out;

    const rows = await this.prisma.workVerification.findMany({
      where: {
        postId: { in: postIds },
        status: 'completed',
        confidence: { gte: VERIFIED_THRESHOLD },
      },
      select: { postId: true, confidence: true, workScore: true },
    });
    for (const r of rows) {
      out[r.postId] = { confidence: r.confidence ?? 0, workScore: r.workScore ?? 0 };
    }
    return out;
  }

  /** §0-10 source selection (shared lib helper — the auto-verify worker uses it too). */
  async selectSource(_postId: string, links: SourceLinks): Promise<VerificationSource | null> {
    return selectVerificationSource(links);
  }

  private async upsertTerminal(
    postId: string,
    status: WorkVerification['status'],
    failureReason: string,
  ): Promise<void> {
    await this.prisma.workVerification.upsert({
      where: { postId },
      create: { postId, status, failureReason },
      update: {
        status,
        failureReason,
        sourceType: null,
        sourceRef: null,
        confidence: null,
        workScore: null,
        completedAt: new Date(),
      },
    });
  }
}
