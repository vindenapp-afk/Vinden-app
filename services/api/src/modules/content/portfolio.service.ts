import {
  Injectable,
  ForbiddenException,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { PostStatus, Prisma, WorkIntentStatus, WorkIntentType } from '@prisma/client';
import { PrismaService } from '../../infra/db/prisma.service';
import { EventDispatcher } from '../../infra/queue/event-dispatcher.service';
import { createDomainEvent } from '../../infra/events/event-factory';
import { generateId } from '../../infra/db/id.helper';
import { postVisibilityPredicate } from '../../domain/content/visibility';
import { DomainException } from '../../common/exceptions/domain.exception';
import { ContentService, EDIT_WINDOW_MS } from './content.service';
import { CreatePortfolioDto, UpdatePortfolioDto } from './schemas/portfolio.schema';
import { GithubService, ResolvedSubmission } from '../github';
import { HatchConfigService } from '../../infra/config/config.service';

/** Stage 9 — intent replace-set item accepted by the barrel + create/update flow. */
export interface WorkIntentInput {
  intentType: WorkIntentType;
  detail?: string;
}

/** A user may hold at most this many portfolio (work) items (arch §8.5). */
export const MAX_PORTFOLIOS_PER_USER = 20;

/**
 * Vinden V1 — pressing "Publish" on a work does NOT make it public. The post
 * enters `pending_verification`, where only its author can see it, and
 * VerificationWorker flips it to `published` once the report clears the
 * confidence threshold. A failed / below-threshold run leaves it here so the
 * author can fix the work and re-submit.
 */
const SUBMITTED_STATUS: PostStatus = 'pending_verification';

/**
 * Stage 3 / WS4 — portfolio (work) editor. A portfolio is a `posts` row
 * (post_type='work') + a `portfolios` row + ordered `portfolio_blocks`. Blocks
 * save via atomic clear-and-batch-insert so the last full save wins (arch §10.2).
 */
@Injectable()
export class PortfolioService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly dispatcher: EventDispatcher,
    private readonly content: ContentService,
    private readonly github: GithubService,
    private readonly config: HatchConfigService,
  ) {}

  /**
   * GitHub project for a publish: resolve the repo and its head commit (network,
   * outside any transaction). Choosing a repository only makes sense when the
   * work is being submitted, because that is when the commit is locked.
   */
  private async resolveGithubProject(
    userId: string,
    githubRepoId: string | undefined,
    submitting: boolean,
  ): Promise<ResolvedSubmission | null> {
    if (!githubRepoId) return null;
    if (!submitting) {
      throw new DomainException(
        'github_project_on_publish',
        'A GitHub project is locked when you publish. Publish the work to submit the repository.',
        422,
      );
    }
    return this.github.resolveSubmission(userId, githubRepoId);
  }

  /**
   * Record the one-time submission inside the work's transaction. A per-user
   * advisory lock serialises concurrent publishes so the allowance cannot be
   * overrun; the unique (user, repo, sha) index rejects a repeat submission.
   */
  private async recordSubmission(
    tx: Prisma.TransactionClient,
    userId: string,
    postId: string,
    s: ResolvedSubmission,
  ) {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`submission:${userId}`}, 0))`;
    const limit = this.config.get('FREE_PROJECT_LIMIT');
    const used = await tx.workSubmission.count({ where: { userId } });
    if (used >= limit) {
      throw new DomainException(
        'project_limit_reached',
        `You have used all ${limit} free project submissions.`,
        422,
        { used, limit },
      );
    }
    const clash = await tx.workSubmission.findUnique({
      where: {
        userId_githubRepoId_commitSha: {
          userId,
          githubRepoId: s.githubRepoId,
          commitSha: s.commitSha,
        },
      },
      select: { postId: true },
    });
    if (clash) {
      throw new DomainException(
        'project_already_submitted',
        'This repository is already submitted at its latest commit. Push new work to submit it again.',
        409,
      );
    }
    await tx.workSubmission.create({ data: { postId, userId, ...s } });
  }

  async createPortfolio(userId: string, dto: CreatePortfolioDto) {
    const count = await this.prisma.portfolio.count({
      where: { post: { authorId: userId, deletedAt: null } },
    });
    if (count >= MAX_PORTFOLIOS_PER_USER) {
      throw new UnprocessableEntityException(
        `You can have at most ${MAX_PORTFOLIOS_PER_USER} work items`,
      );
    }
    await this.content.assertOwnedMedia(userId, dto.coverMediaId);
    await this.validateProject(userId, dto.projectId);
    const submission = await this.resolveGithubProject(
      userId,
      dto.githubRepoId,
      dto.status === 'published',
    );

    const postId = generateId();
    await this.prisma.$transaction(async (tx) => {
      const projectId = await this.resolveProjectId(tx, userId, dto);
      await tx.post.create({
        data: {
          id: postId,
          authorId: userId,
          postType: 'work',
          visibility: dto.visibility,
          // "Publish" means "submit for verification" — see SUBMITTED_STATUS.
          status: dto.status === 'published' ? SUBMITTED_STATUS : dto.status,
        },
      });
      await tx.portfolio.create({
        data: {
          postId,
          title: dto.title,
          shortDescription: dto.shortDescription ?? null,
          workType: dto.workType,
          startDate: dto.startDate ? new Date(dto.startDate) : null,
          endDate: dto.endDate ? new Date(dto.endDate) : null,
          isCurrent: dto.isCurrent,
          selfProject: dto.selfProject,
          visibility: dto.visibility,
          coverMediaId: dto.coverMediaId ?? null,
          projectId,
          githubUrl: submission?.repoUrl ?? null,
          figmaUrl: dto.figmaUrl ?? null,
          youtubeUrl: dto.youtubeUrl ?? null,
          docsUrl: dto.docsUrl ?? null,
          mediumUrl: dto.mediumUrl ?? null,
          dribbbleUrl: dto.dribbbleUrl ?? null,
          dribbbleProfileUrl: dto.dribbbleProfileUrl ?? null,
        },
      });
      if (submission) await this.recordSubmission(tx, userId, postId, submission);
      await this.writeBlocks(tx, postId, dto.blocks);
      await this.writeContributors(tx, postId, dto.contributorUserIds);
      // Stage 9 — authored skills/intents ship with the create form.
      await this.replaceWorkSkills(tx, postId, dto.skills ?? []);
      await this.replaceWorkIntents(tx, postId, dto.intents ?? []);
    });

    if (dto.status === 'published') {
      await this.dispatcher.emit(
        createDomainEvent('work.submitted', 'portfolio', postId, userId, { authorId: userId }),
      );
    }
    return this.getPortfolio(userId, postId);
  }

  async updatePortfolio(userId: string, postId: string, dto: UpdatePortfolioDto) {
    const post = await this.prisma.post.findFirst({
      where: { id: postId, postType: 'work', deletedAt: null },
    });
    if (!post) throw new NotFoundException('Portfolio not found');
    if (post.authorId !== userId) {
      throw new ForbiddenException('You can only edit your own work items');
    }
    // The 4-hour window protects work that is already LIVE (readers have seen
    // it). A draft, or a work still waiting on / rejected by verification, has
    // never been public — the author must be able to fix it and re-submit for
    // as long as it takes, which is the whole point of the gate.
    if (post.status === 'published' && Date.now() - post.createdAt.getTime() > EDIT_WINDOW_MS) {
      throw new ForbiddenException('Work items can only be edited within 4 hours of posting');
    }
    await this.content.assertOwnedMedia(userId, dto.coverMediaId);
    await this.validateProject(userId, dto.projectId);

    // A draft the author is now publishing joins the verification queue like a
    // fresh publish; a work already awaiting the gate stays where it is and
    // simply re-enters the pipeline with the corrected content.
    const nextStatus: PostStatus =
      post.status === 'draft' && dto.status === 'published' ? SUBMITTED_STATUS : post.status;

    // One-time submission: a submitted repository and commit never change.
    // The repo URL is server-owned, so an edit keeps whatever is stored.
    const existing = await this.prisma.workSubmission.findUnique({
      where: { postId },
      select: { githubRepoId: true, commitSha: true },
    });
    let submission: ResolvedSubmission | null = null;
    if (dto.githubRepoId && existing) {
      if (dto.githubRepoId !== existing.githubRepoId) {
        throw new DomainException(
          'project_submission_locked',
          `This project is already submitted at commit ${existing.commitSha.slice(0, 7)}. Create a new work to submit another repository or a newer commit.`,
          409,
        );
      }
    } else if (dto.githubRepoId) {
      submission = await this.resolveGithubProject(
        userId,
        dto.githubRepoId,
        nextStatus === SUBMITTED_STATUS,
      );
    }

    await this.prisma.$transaction(async (tx) => {
      const projectId = await this.resolveProjectId(tx, userId, dto);
      await tx.post.update({
        where: { id: postId },
        data: { visibility: dto.visibility, status: nextStatus, editedAt: new Date() },
      });
      await tx.portfolio.update({
        where: { postId },
        data: {
          title: dto.title,
          shortDescription: dto.shortDescription ?? null,
          workType: dto.workType,
          startDate: dto.startDate ? new Date(dto.startDate) : null,
          endDate: dto.endDate ? new Date(dto.endDate) : null,
          isCurrent: dto.isCurrent,
          selfProject: dto.selfProject,
          visibility: dto.visibility,
          coverMediaId: dto.coverMediaId ?? null,
          projectId,
          ...(submission ? { githubUrl: submission.repoUrl } : {}),
          figmaUrl: dto.figmaUrl ?? null,
          youtubeUrl: dto.youtubeUrl ?? null,
          docsUrl: dto.docsUrl ?? null,
          mediumUrl: dto.mediumUrl ?? null,
          dribbbleUrl: dto.dribbbleUrl ?? null,
          dribbbleProfileUrl: dto.dribbbleProfileUrl ?? null,
        },
      });
      if (submission) await this.recordSubmission(tx, userId, postId, submission);
      // Atomic clear-and-batch-insert: last full save wins, no interleaving.
      await tx.portfolioBlock.deleteMany({ where: { portfolioId: postId } });
      await this.writeBlocks(tx, postId, dto.blocks);
      await tx.portfolioContributor.deleteMany({ where: { portfolioId: postId } });
      await this.writeContributors(tx, postId, dto.contributorUserIds);
      // Stage 9 — replace-set skills (vouch-protected) + intents within the window.
      await this.replaceWorkSkills(tx, postId, dto.skills ?? []);
      await this.replaceWorkIntents(tx, postId, dto.intents ?? []);
    });

    if (nextStatus === SUBMITTED_STATUS) {
      // Re-submit: the pipeline re-reads the (now corrected) source and skills,
      // and the work only goes live if this run clears the threshold.
      await this.dispatcher.emit(
        createDomainEvent('work.submitted', 'portfolio', postId, userId, { authorId: userId }),
      );
    } else if (nextStatus === 'published') {
      // An already-live work: re-index only. Its existing report is flagged
      // `stale` by the GET when the edit changed the verification source, and
      // the author can re-verify manually — an edit never un-publishes.
      await this.dispatcher.emit(
        createDomainEvent('post.updated', 'portfolio', postId, userId, { authorId: userId }),
      );
    }
    return this.getPortfolio(userId, postId);
  }

  async getPortfolio(viewerId: string, postId: string) {
    const post = await this.prisma.post.findFirst({
      where: { id: postId, postType: 'work', deletedAt: null },
      include: {
        author: {
          select: {
            id: true,
            username: true,
            firstName: true,
            lastName: true,
            avatarUrl: true,
            headline: true,
            isVerified: true,
          },
        },
        portfolio: {
          include: {
            project: true,
            blocks: { orderBy: { ordinal: 'asc' } },
            contributors: true,
          },
        },
      },
    });
    if (!post || !post.portfolio) throw new NotFoundException('Portfolio not found');

    if (post.authorId !== viewerId) {
      // Vinden V1: a work is world-readable only once verification promoted it
      // to `published`. Drafts and works awaiting/failing the gate 404 for
      // everyone but the author — same collapse-to-404 rule as visibility.
      if (post.status !== 'published') throw new NotFoundException('Portfolio not found');
      const [row] = await this.prisma.$queryRaw<{ ok: boolean }[]>`
        SELECT ${postVisibilityPredicate(
          viewerId,
          Prisma.raw('p.author_id'),
          Prisma.raw('p.visibility'),
          Prisma.raw('p.community_id'),
        )} AS ok
        FROM posts p WHERE p.id = ${postId}::uuid`;
      if (!row?.ok) throw new NotFoundException('Portfolio not found');
    }

    const p = post.portfolio;
    const flags = await this.content.viewerFlags(viewerId, [postId]);
    const [skills, intents, submission] = await Promise.all([
      this.prisma.workSkill.findMany({
        where: { postId },
        select: { skill: true },
        orderBy: { skill: 'asc' },
      }),
      this.prisma.workIntent.findMany({
        where: { postId },
        orderBy: { createdAt: 'asc' },
      }),
      this.prisma.workSubmission.findUnique({
        where: { postId },
        select: {
          repoFullName: true,
          repoUrl: true,
          branch: true,
          commitSha: true,
          lockedAt: true,
        },
      }),
    ]);
    return {
      id: post.id,
      author: post.author,
      postType: post.postType,
      visibility: post.visibility,
      status: post.status,
      title: p.title,
      shortDescription: p.shortDescription,
      workType: p.workType,
      startDate: p.startDate,
      endDate: p.endDate,
      isCurrent: p.isCurrent,
      selfProject: p.selfProject,
      coverMediaId: p.coverMediaId,
      project: p.project,
      githubUrl: p.githubUrl,
      // The one-time GitHub submission (repo + locked commit), if any.
      submission,
      figmaUrl: p.figmaUrl,
      youtubeUrl: p.youtubeUrl,
      docsUrl: p.docsUrl,
      mediumUrl: p.mediumUrl,
      dribbbleUrl: p.dribbbleUrl,
      dribbbleProfileUrl: p.dribbbleProfileUrl,
      blocks: p.blocks.map((b) => ({
        ordinal: b.ordinal,
        blockType: b.blockType,
        contentText: b.contentText,
        mediaId: b.mediaId,
        meta: b.meta,
      })),
      contributorUserIds: p.contributors.map((c) => c.userId),
      // Stage 9 — authored metadata + works-only denorm counters.
      skills: skills.map((s) => s.skill),
      intents: intents.map((i) => ({
        id: i.id,
        intentType: i.intentType,
        detail: i.detail,
        status: i.status,
      })),
      vouchCount: p.vouchCount,
      viewCount: p.viewCount,
      counts: {
        comment: post.commentCount,
        share: post.shareCount,
        save: post.saveCount,
      },
      createdAt: post.createdAt,
      editedAt: post.editedAt,
      ...flags[postId],
    };
  }

  // ---- Stage 9: work skills & intents (edit-window-EXEMPT barrel methods) ----

  /**
   * Replace a work's skill set (owner-only, NOT window-gated). Removing a skill
   * that carries ≥1 vouch is rejected (`409 skill_has_vouches`) so a voucher's
   * signal is never silently destroyed by re-tagging; additions always allowed.
   */
  async setWorkSkills(postId: string, userId: string, skills: string[]) {
    await this.assertWorkOwner(postId, userId);
    const normalized = [...new Set(skills.map((s) => s.trim().toLowerCase()).filter(Boolean))];
    await this.prisma.$transaction((tx) => this.replaceWorkSkills(tx, postId, normalized));
    return { skills: normalized };
  }

  /** Replace a work's intent set (owner-only, NOT window-gated). Emits work.intent_set. */
  async setWorkIntents(postId: string, userId: string, intents: WorkIntentInput[]) {
    await this.assertWorkOwner(postId, userId);
    await this.prisma.$transaction((tx) => this.replaceWorkIntents(tx, postId, intents));
    await this.dispatcher.emit(
      createDomainEvent('work.intent_set', 'post', postId, userId, {
        intentTypes: intents.map((i) => i.intentType),
      }),
    );
    return this.listWorkIntents(postId);
  }

  /** Flip one intent's status open⇄filled (owner-only, NOT window-gated). */
  async setIntentStatus(
    postId: string,
    intentId: string,
    userId: string,
    status: WorkIntentStatus,
  ) {
    await this.assertWorkOwner(postId, userId);
    const intent = await this.prisma.workIntent.findFirst({
      where: { id: intentId, postId },
      select: { id: true },
    });
    if (!intent) throw new NotFoundException('Intent not found');
    const updated = await this.prisma.workIntent.update({
      where: { id: intentId },
      data: { status },
    });
    return {
      id: updated.id,
      intentType: updated.intentType,
      detail: updated.detail,
      status: updated.status,
    };
  }

  private async assertWorkOwner(postId: string, userId: string): Promise<{ authorId: string }> {
    const post = await this.prisma.post.findFirst({
      where: { id: postId, postType: 'work', deletedAt: null },
      select: { authorId: true },
    });
    if (!post) throw new NotFoundException('Work not found');
    if (post.authorId !== userId) {
      throw new ForbiddenException('You can only manage your own work');
    }
    return { authorId: post.authorId };
  }

  private async listWorkIntents(postId: string) {
    const intents = await this.prisma.workIntent.findMany({
      where: { postId },
      orderBy: { createdAt: 'asc' },
    });
    return {
      intents: intents.map((i) => ({
        id: i.id,
        intentType: i.intentType,
        detail: i.detail,
        status: i.status,
      })),
    };
  }

  /** Vouch-protected replace-set of work skills. Assumes inputs already normalized. */
  private async replaceWorkSkills(
    tx: Prisma.TransactionClient,
    postId: string,
    newSkills: string[],
  ) {
    const deduped = [...new Set(newSkills)];
    const current = (
      await tx.workSkill.findMany({ where: { postId }, select: { skill: true } })
    ).map((s) => s.skill);
    const currentSet = new Set(current);
    const newSet = new Set(deduped);

    const removed = current.filter((s) => !newSet.has(s));
    if (removed.length > 0) {
      const vouched = await tx.workVouch.findMany({
        where: { postId, skill: { in: removed } },
        select: { skill: true },
        distinct: ['skill'],
      });
      const blocked = vouched.map((v) => v.skill);
      if (blocked.length > 0) {
        throw new DomainException(
          'skill_has_vouches',
          'Cannot remove a skill that has vouches',
          409,
          { skills: blocked },
        );
      }
      await tx.workSkill.deleteMany({ where: { postId, skill: { in: removed } } });
    }

    const added = deduped.filter((s) => !currentSet.has(s));
    if (added.length > 0) {
      await tx.workSkill.createMany({
        data: added.map((skill) => ({ postId, skill })),
        skipDuplicates: true,
      });
    }
  }

  /** Atomic replace-set of work intents (removal is how "closed" happens). */
  private async replaceWorkIntents(
    tx: Prisma.TransactionClient,
    postId: string,
    intents: WorkIntentInput[],
  ) {
    await tx.workIntent.deleteMany({ where: { postId } });
    if (intents.length > 0) {
      // Dedupe by type defensively (Zod already enforces one-per-type).
      const seen = new Set<string>();
      const rows = [] as {
        id: string;
        postId: string;
        intentType: WorkIntentType;
        detail: string | null;
      }[];
      for (const it of intents) {
        if (seen.has(it.intentType)) continue;
        seen.add(it.intentType);
        rows.push({
          id: generateId(),
          postId,
          intentType: it.intentType,
          detail: it.detail ?? null,
        });
      }
      await tx.workIntent.createMany({ data: rows });
    }
  }

  // ---- Helpers ------------------------------------------------------------

  private async validateProject(userId: string, projectId: string | undefined) {
    if (!projectId) return;
    const project = await this.prisma.project.findUnique({
      where: { id: projectId },
      select: { ownerId: true },
    });
    if (!project || project.ownerId !== userId) {
      throw new ForbiddenException('Project not found or not owned by you');
    }
  }

  private async resolveProjectId(
    tx: Prisma.TransactionClient,
    userId: string,
    dto: CreatePortfolioDto,
  ): Promise<string | null> {
    if (dto.projectId) return dto.projectId;
    if (dto.newProject) {
      const id = generateId();
      await tx.project.create({
        data: {
          id,
          ownerId: userId,
          title: dto.newProject.title,
          logoMediaId: dto.newProject.logoMediaId ?? null,
          category: dto.newProject.category,
        },
      });
      return id;
    }
    return null;
  }

  private async writeBlocks(
    tx: Prisma.TransactionClient,
    portfolioId: string,
    blocks: CreatePortfolioDto['blocks'],
  ) {
    if (!blocks || blocks.length === 0) return;
    // Normalize ordinals to a dense 0..n-1 sequence in submitted order so the
    // UNIQUE(portfolio_id, ordinal) constraint can never be violated by a
    // client that sends duplicate or sparse ordinals.
    const ordered = [...blocks].sort((a, b) => a.ordinal - b.ordinal);
    await tx.portfolioBlock.createMany({
      data: ordered.map((b, i) => ({
        id: generateId(),
        portfolioId,
        ordinal: i,
        blockType: b.blockType,
        contentText: b.contentText ?? null,
        mediaId: b.mediaId ?? null,
        meta: (b.meta ?? undefined) as Prisma.InputJsonValue | undefined,
      })),
    });
  }

  private async writeContributors(
    tx: Prisma.TransactionClient,
    portfolioId: string,
    contributorUserIds: string[] | undefined,
  ) {
    if (!contributorUserIds || contributorUserIds.length === 0) return;
    await tx.portfolioContributor.createMany({
      data: [...new Set(contributorUserIds)].map((userId) => ({ portfolioId, userId })),
      skipDuplicates: true,
    });
  }
}
