import { Processor, OnWorkerEvent } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Job } from 'bullmq';
import { QUEUES } from '../infra/queue/queues';
import { DomainEvent } from '../infra/events/event-envelope';
import { PrismaService } from '../infra/db/prisma.service';
import { HatchConfigService } from '../infra/config/config.service';
import { EventDispatcher } from '../infra/queue/event-dispatcher.service';
import { createDomainEvent } from '../infra/events/event-factory';
import { IdempotentEventHandler } from '../infra/queue/idempotent-handler';
import { matchOwnership, OwnershipEvidence } from '../domain/verification/ownership';
import { SlidingWindowRateLimiter } from '../infra/redis/rate-limiter';
import {
  VERIFICATION_DAILY_LIMIT,
  VERIFICATION_LIMIT_REASON,
  verificationLimitKey,
} from '../domain/verification/daily-limit';
import {
  DribbbleVerifyPayload,
  GdriveVerifyPayload,
  GithubVerifyPayload,
  MediumVerifyPayload,
  scoreDribbble,
  scoreGithub,
  scoreMedium,
  scorePdf,
  VerificationScore,
} from '../domain/verification/scoring';
import {
  canonicalizeSkills,
  canonicalizeSkillScores,
  normalizeSkill,
  SkillScoreEntry,
} from '../domain/verification/skills';
import {
  claimVerificationRun,
  selectVerificationSource,
  startVerificationRun,
} from '../domain/verification/source';
import {
  GITHUB_RECONNECT_REASON,
  isVerificationFinal,
} from '../domain/verification/submission-lock';
import { GithubService } from '../domain/github';
import { DomainException } from '../common/exceptions/domain.exception';
import { VERIFIED_THRESHOLD } from '../domain/verification/constants';
import { MAX_WORK_SKILLS } from '../domain/work/work.constants';
import {
  classifySidecarFailure,
  exhaustedReason,
  SidecarFailure,
  SidecarPermanentError,
  SidecarRetryableError,
  verificationBackoff,
} from '../domain/verification/sidecar-failures';

// Github path now also downloads a code-sample tarball + sends larger prompts.
const SIDECAR_TIMEOUT_MS = 120_000;

// A skill is VERIFIED when the evidence clearly supports it (61+ = the
// "clear direct evidence" band of the scoring rubric). After a completed run
// the work's tags are exactly the verified set — weaker claims/detections
// (e.g. "MIT License" scoring 30) never land on the card.
const VERIFIED_SKILL_MIN_SCORE = 61;

// Sidecar 422 reasons are terminal (no retry). Other failures follow the
// provider error taxonomy in domain/verification/sidecar-failures.ts: provider
// configuration errors and rejected requests fail at once (UnrecoverableError),
// invalid model output gets one retry, transient ones ride BullMQ retries
// (3 attempts, exponential backoff or Retry-After) → onFailed marks `failed`.
//
// `repo_not_accessible` and `download_failed` are deliberately NOT here: an
// outage or a lost access grant says nothing about the work, so the run ends
// `failed` (the author may request verification again) instead of a final
// `unverifiable` that would burn a one-time submission (owner decision #3).
const UNVERIFIABLE_REASONS = new Set([
  'invalid_repo_url',
  'unsupported_format',
  'no_extractable_text',
  'file_too_large',
  'invalid_gdrive_url',
  'file_not_accessible', // Google doc not link-shared
  // Medium (Research.md §Medium J). `medium_post_not_accessible` covers the
  // whole three-channel chain failing — deleted, never public, or blocked.
  'invalid_medium_url',
  'medium_post_not_accessible',
  'medium_no_extractable_text',
  // Dribbble (Research.md §Dribbble J). The SHOT page being unreadable is not
  // in this list on purpose — it is expected (WAF) and never fails a run; only
  // the profile, which is the whole evidence base, is terminal.
  'invalid_dribbble_url',
  'invalid_dribbble_profile_url',
  'dribbble_profile_not_accessible',
  'dribbble_no_extractable_text',
  // One-time GitHub submission: the locked commit is gone (force-pushed away).
  'commit_not_found',
]);

/**
 * Vinden V1 (WS4) — verification pipeline worker. Consumes `work.submitted`
 * (auto-verify: creates the run + re-emits requested) and
 * `work.verification.requested`: re-checks the row is still the requested run,
 * calls the stateless sidecar for RAW public evidence, matches ownership
 * Nest-side (PII stays here, §0-7), computes confidence + Work Score purely
 * (§0-8), upserts the report, and emits `work.verification.completed`
 * actor-less. Mirrors ResumeParseWorker's error ladder.
 *
 * This worker also owns the PUBLISH GATE: a work sits in
 * `pending_verification` (author-visible only) from the moment it is submitted,
 * and only a run whose confidence clears VERIFIED_THRESHOLD flips it to
 * `published` + emits `work.published`. Every other outcome — below threshold,
 * failed, unverifiable, no source at all — leaves it unpublished so the author
 * can fix the work and re-submit.
 */
@Processor(QUEUES.VERIFICATION, {
  concurrency: 2,
  // The queue's backoff type is 'verification' (queue.module): exponential,
  // stretched to the provider's Retry-After on a 429.
  settings: { backoffStrategy: verificationBackoff },
})
export class VerificationWorker extends IdempotentEventHandler {
  private readonly logger = new Logger(VerificationWorker.name);

  get consumerName() {
    return 'verification';
  }

  constructor(
    private prisma: PrismaService,
    private config: HatchConfigService,
    private dispatcher: EventDispatcher,
    private github: GithubService,
    private rateLimiter: SlidingWindowRateLimiter,
  ) {
    super();
  }

  /**
   * The author's GitHub token for a submission run. Null when the run was
   * closed instead (access gone: the author must reconnect). GitHub being
   * unreachable is retried like any other transient failure.
   */
  private async githubToken(postId: string, authorId: string): Promise<string | null> {
    try {
      return await this.github.getAccessToken(authorId);
    } catch (e) {
      if (e instanceof DomainException && e.code === 'github_unavailable') {
        throw new SidecarRetryableError('github_unavailable');
      }
      const reason =
        e instanceof DomainException && e.code === 'github_not_configured'
          ? 'github_not_configured'
          : GITHUB_RECONNECT_REASON;
      await this.markTerminal(postId, 'failed', reason, authorId);
      return null;
    }
  }

  async handle(event: DomainEvent, job?: Job<DomainEvent>): Promise<void> {
    if (event.type === 'work.submitted') return this.autoRequest(event);
    if (event.type !== 'work.verification.requested') return;
    const { postId } = (event.payload ?? {}) as { postId?: string };
    if (!postId) return;

    // Re-check: work alive + row still processing (a delete or a newer terminal
    // state supersedes this run — the ResumeParseWorker supersession guard).
    const row = await this.prisma.workVerification.findUnique({ where: { postId } });
    if (!row || row.status !== 'processing' || !row.sourceType || !row.sourceRef) {
      this.logger.debug(`Verification for ${postId} superseded; skipping`);
      return;
    }
    const post = await this.prisma.post.findFirst({
      where: { id: postId, postType: 'work', deletedAt: null },
      select: {
        authorId: true,
        status: true,
        author: {
          // `username` is the Medium @handle arm's comparison target.
          select: { firstName: true, lastName: true, primaryEmail: true, username: true },
        },
      },
    });
    if (!post) {
      this.logger.debug(`Work ${postId} deleted mid-pipeline; no-op`);
      return;
    }

    const user = {
      name: [post.author.firstName, post.author.lastName].filter(Boolean).join(' ') || null,
      email: post.author.primaryEmail,
    };

    // The user's claimed skills (work_skills) — the sidecar scores each one
    // 0..100 against the evidence (per-skill scoring).
    const claimed = await this.prisma.workSkill.findMany({
      where: { postId },
      select: { skill: true },
      orderBy: { skill: 'asc' },
    });
    const claimedSkills = claimed.map((s) => s.skill);

    let res: Response;
    // The author's connected GitHub login, compared with the commit accounts
    // (owner decision #1). Only submissions have one; legacy runs stay null.
    let connectedLogin: string | null = null;
    if (row.sourceType === 'github') {
      // One-time submission: read the locked commit with the author's token
      // (private repositories too). Legacy works without a submission keep the
      // anonymous public read of the default branch.
      const submission = await this.prisma.workSubmission.findUnique({
        where: { postId },
        select: { repoUrl: true, commitSha: true },
      });
      if (submission) {
        const token = await this.githubToken(postId, post.authorId);
        if (token === null) return;
        const connection = await this.prisma.githubConnection.findUnique({
          where: { userId: post.authorId },
          select: { login: true },
        });
        connectedLogin = connection?.login ?? null;
        res = await this.callSidecar('/v1/verify/github', {
          repo_url: submission.repoUrl,
          ref: submission.commitSha,
          access_token: token,
          claimed_skills: claimedSkills,
        });
      } else {
        res = await this.callSidecar('/v1/verify/github', {
          repo_url: row.sourceRef,
          claimed_skills: claimedSkills,
        });
      }
    } else if (row.sourceType === 'medium') {
      res = await this.callSidecar('/v1/verify/medium', {
        url: row.sourceRef,
        claimed_skills: claimedSkills,
      });
    } else if (row.sourceType === 'dribbble') {
      // `sourceRef` is the shot; the profile that proves it is theirs lives on
      // the portfolio and is read back here (see selectVerificationSource).
      const profileUrl = await this.dribbbleProfileUrl(postId);
      if (!profileUrl) {
        await this.markTerminal(postId, 'unverifiable', 'dribbble_profile_missing', post.authorId);
        return;
      }
      res = await this.callSidecar('/v1/verify/dribbble', {
        shot_url: row.sourceRef,
        profile_url: profileUrl,
        claimed_skills: claimedSkills,
      });
    } else if (row.sourceType === 'gdoc' || row.sourceType === 'gslides') {
      res = await this.callSidecar('/v1/verify/gdrive', {
        url: row.sourceRef,
        claimed_skills: claimedSkills,
      });
    } else {
      // pdf | pptx: uploaded files are no longer a verification source.
      await this.markTerminal(postId, 'unverifiable', 'unsupported_source', post.authorId);
      return;
    }

    if (res.status === 422) {
      const body = await this.safeJson(res);
      const reason = this.reasonOf(body, 'unverifiable_source');
      if (reason === 'github_token_rejected') {
        // GitHub refused the author's token: drop it and ask them to reconnect.
        await this.github.markRevoked(post.authorId);
        await this.markTerminal(postId, 'failed', GITHUB_RECONNECT_REASON, post.authorId);
        return;
      }
      const status = UNVERIFIABLE_REASONS.has(reason) ? 'unverifiable' : 'failed';
      await this.markTerminal(postId, status, reason, post.authorId);
      return;
    }
    if (!res.ok) {
      const failure = classifySidecarFailure(
        res.status,
        await this.safeJson(res),
        res.headers.get('retry-after'),
      );
      return this.onSidecarFailure(postId, post.authorId, failure, res.status, job);
    }

    const payload = await this.safeJson(res);
    if (!payload) throw new SidecarRetryableError('sidecar_unavailable', null, 'unparseable JSON');

    let score: VerificationScore;
    let detectedSkills: string[];
    let skillScores: SkillScoreEntry[];
    if (row.sourceType === 'github') {
      const gh = payload as GithubVerifyPayload;
      const evidence: OwnershipEvidence = {
        kind: 'github',
        ownerDisplayName: gh.source?.owner?.display_name ?? null,
        ownerPublicEmail: gh.source?.owner?.public_email ?? null,
        commitAuthors: gh.source?.commit_authors ?? [],
        commitCountSampled: gh.source?.commit_count_sampled ?? 0,
        connectedLogin,
        ownerLogin: gh.source?.owner?.login ?? null,
        commitAccounts: gh.source?.commit_accounts ?? [],
        commitAccountsSampled: gh.source?.commit_accounts_sampled ?? 0,
      };
      const ownership = matchOwnership(user, evidence);
      score = scoreGithub(gh, ownership);
      detectedSkills = canonicalizeSkills([
        ...(gh.detected_technologies ?? []),
        ...Object.keys(gh.source?.languages ?? {}),
      ]);
      skillScores = canonicalizeSkillScores(gh.skill_scores);
      payload.ownership = ownership;
    } else if (row.sourceType === 'medium') {
      // Medium exposes no email and no account linking, so ownership rests on
      // the byline, the @handle, and whether the article links to something
      // the author independently attached to this work (Research §C2).
      const md = payload as MediumVerifyPayload;
      const evidence: OwnershipEvidence = {
        kind: 'medium',
        authorName: md.medium?.author_name ?? null,
        authorHandle: md.medium?.author_handle ?? null,
        hatchUsername: post.author.username,
        outboundLinks: md.medium?.outbound_links ?? [],
        claimedLinks: await this.claimedWorkLinks(postId),
        extractedAuthors: md.extracted_authors ?? [],
      };
      const ownership = matchOwnership(user, evidence);
      score = scoreMedium(md, ownership);
      detectedSkills = canonicalizeSkills(md.detected_topics ?? []);
      skillScores = canonicalizeSkillScores(md.skill_scores);
      payload.ownership = ownership;
    } else if (row.sourceType === 'dribbble') {
      // Dribbble's shot page is WAF-blocked, so ownership rests on the profile:
      // its display name, its handle, and — the arm that actually binds work to
      // person — whether the shot is in that profile's own grid (Research §C2).
      const db = payload as DribbbleVerifyPayload;
      const evidence: OwnershipEvidence = {
        kind: 'dribbble',
        displayName: db.profile?.display_name ?? null,
        username: db.profile?.username ?? null,
        hatchUsername: post.author.username,
        shotListedOnProfile: db.shot?.listed_on_profile ?? false,
        extractedAuthors: db.extracted_authors ?? [],
      };
      const ownership = matchOwnership(user, evidence);
      score = scoreDribbble(db, ownership);
      detectedSkills = canonicalizeSkills(db.detected_topics ?? []);
      skillScores = canonicalizeSkillScores(db.skill_scores);
      payload.ownership = ownership;
    } else {
      // gdoc | gslides. Drive owner metadata (platform API key) is the primary ownership arm;
      // the exported content itself scores through the shared PDF scorer.
      const gd = payload as GdriveVerifyPayload;
      const evidence: OwnershipEvidence = {
        kind: 'gdrive',
        ownerDisplayName: gd.drive?.owner_display_name ?? null,
        ownerEmail: gd.drive?.owner_email ?? null,
        extractedAuthors: gd.extracted_authors ?? [],
      };
      const ownership = matchOwnership(user, evidence);
      score = scorePdf(gd, ownership);
      detectedSkills = canonicalizeSkills(gd.detected_topics ?? []);
      skillScores = canonicalizeSkillScores(gd.skill_scores);
      payload.ownership = ownership;
    }

    // Verified-skills overwrite: the work card shows ONLY skills the evidence
    // supports. The user's claimed tags went into the scoring prompt; now the
    // whole `work_skills` set is REPLACED by the verified set — every skill
    // (claimed or AI-detected) scoring ≥ VERIFIED_SKILL_MIN_SCORE, strongest
    // first, capped at MAX_WORK_SKILLS. Two carve-outs: vouched tags are never
    // removed (a voucher's signal outlives re-verification), and alias
    // collisions keep the vouched/raw spelling (react.js beats react).
    const vouched = await this.prisma.workVouch.findMany({
      where: { postId },
      select: { skill: true },
      distinct: ['skill'],
    });
    const seen = new Set<string>();
    const finalSkills: string[] = [];
    for (const { skill } of vouched) {
      const n = normalizeSkill(skill);
      if (n && !seen.has(n)) {
        seen.add(n);
        finalSkills.push(skill);
      }
    }
    const verifiedSkills = [...skillScores]
      .filter((s) => s.score >= VERIFIED_SKILL_MIN_SCORE)
      .sort((a, b) => b.score - a.score);
    for (const { skill } of verifiedSkills) {
      if (finalSkills.length >= MAX_WORK_SKILLS) break;
      if (seen.has(skill)) continue; // skillScores entries are already canonical
      seen.add(skill);
      finalSkills.push(skill);
    }

    const verified = score.confidence >= VERIFIED_THRESHOLD;

    // Sandbox prototype: execute the submitted commit's own build and tests.
    const runSandbox =
      this.config.get('SANDBOX_ENABLED') &&
      row.sourceType === 'github' &&
      !!(await this.prisma.workSubmission.findUnique({
        where: { postId },
        select: { postId: true },
      }));

    const events = {
      sandbox: createDomainEvent('work.sandbox.requested', 'post', postId, null, {
        postId,
        authorId: post.authorId,
      }),
      completed: createDomainEvent('work.verification.completed', 'post', postId, null, {
        targetUserId: post.authorId,
        postId,
        confidence: score.confidence,
        workScore: score.workScore,
        verified,
      }),
      published: createDomainEvent('work.published', 'portfolio', postId, post.authorId, {
        authorId: post.authorId,
      }),
    };

    // One transaction for the whole outcome: the report, the verified skills,
    // the publish gate and the outbox records of the events. Before, a crash
    // between these writes left a `completed` report on a work that never went
    // live, and a redelivered job skipped it as superseded.
    const outcome = await this.prisma.$transaction(async (tx) => {
      // Supersession-guarded write: only the still-processing run may complete.
      const updated = await tx.workVerification.updateMany({
        where: { postId, status: 'processing', sourceRef: row.sourceRef },
        data: {
          status: 'completed',
          confidence: score.confidence,
          workScore: score.workScore,
          scoreComponents: score.scoreComponents as unknown as Prisma.InputJsonValue,
          strongSignals: score.strongSignals as unknown as Prisma.InputJsonValue,
          weakSignals: score.weakSignals as unknown as Prisma.InputJsonValue,
          concerns: score.concerns as unknown as Prisma.InputJsonValue,
          detectedSkills,
          skillScores: skillScores as unknown as Prisma.InputJsonValue,
          stepOutputs: payload as Prisma.InputJsonValue,
          failureReason: null,
          completedAt: new Date(),
        },
      });
      if (updated.count === 0) return null;
      await tx.workSkill.deleteMany({ where: { postId, skill: { notIn: finalSkills } } });
      await tx.workSkill.createMany({
        data: finalSkills.map((skill) => ({ postId, skill })),
        skipDuplicates: true,
      });
      // The publish gate. A passing run is the ONLY thing that makes a
      // submitted work public; a below-threshold one leaves it in
      // `pending_verification`. `created_at` is reset to the go-live moment so
      // the feed's recency keyset orders it as freshly published. The status
      // filter makes this idempotent.
      let published = false;
      if (verified && post.status === 'pending_verification') {
        const promoted = await tx.post.updateMany({
          where: { id: postId, status: 'pending_verification', deletedAt: null },
          data: { status: 'published', createdAt: new Date() },
        });
        published = promoted.count === 1;
      }
      if (runSandbox) await this.dispatcher.record(tx, events.sandbox);
      await this.dispatcher.record(tx, events.completed);
      if (published) await this.dispatcher.record(tx, events.published);
      return { published };
    });
    if (!outcome) {
      this.logger.debug(`Verification for ${postId} superseded during pipeline; dropped`);
      return;
    }

    // Deliver after commit (the outbox relay retries anything not delivered here).
    if (runSandbox) await this.dispatcher.emit(events.sandbox);
    await this.dispatcher.emit(events.completed);
    if (outcome.published) await this.dispatcher.emit(events.published);
  }

  /**
   * Act on a classified sidecar failure. Permanent ones are recorded on the
   * run now and fail the job without retries (UnrecoverableError, so BullMQ
   * neither retries nor waits for attempts to run out); the work stays
   * unpublished. Retryable ones throw for BullMQ; onFailed records them if
   * the retries run out.
   */
  private async onSidecarFailure(
    postId: string,
    authorId: string,
    failure: SidecarFailure,
    status: number,
    job?: Job<DomainEvent>,
  ): Promise<never> {
    const attempt = (job?.attemptsMade ?? 0) + 1;
    const lastAttempt = failure.decision === 'invalid_output' && attempt >= 2; // one retry
    if (failure.decision === 'provider_config' || failure.decision === 'permanent' || lastAttempt) {
      this.logger.warn(
        `Verification for ${postId} failed permanently: ${failure.reason} (HTTP ${status}, attempt ${attempt}); not retried`,
      );
      await this.markTerminal(postId, 'failed', failure.reason, authorId);
      throw new SidecarPermanentError(failure.reason);
    }
    const retryAfterMs = failure.decision === 'transient' ? failure.retryAfterMs : null;
    throw new SidecarRetryableError(failure.reason, retryAfterMs, `HTTP ${status}`);
  }

  /**
   * Auto-verify on submit: consumes `work.submitted`, creates the processing
   * row exactly like the manual POST, and re-emits
   * `work.verification.requested` actor-less so the normal pipeline runs.
   *
   * No verifiable source is now a TERMINAL `unverifiable` report rather than a
   * silent skip: with the publish gate in place a sourceless work would sit
   * invisible forever with nothing on screen explaining why, so the author gets
   * a report saying exactly what to add.
   */
  private async autoRequest(event: DomainEvent): Promise<void> {
    const postId = event.entity_id;
    const post = await this.prisma.post.findFirst({
      where: {
        id: postId,
        postType: 'work',
        deletedAt: null,
        status: { in: ['pending_verification', 'published'] },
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
    if (!post?.portfolio) return; // deleted or not a work — nothing to verify

    const existing = await this.prisma.workVerification.findUnique({
      where: { postId },
      select: { status: true },
    });
    if (existing?.status === 'processing') return; // a run is already in flight
    // One-time verification: a submitted project with a result is never re-run
    // (an edit re-submitting the work lands here).
    if (isVerificationFinal(existing?.status)) {
      const submitted = await this.prisma.workSubmission.findUnique({
        where: { postId },
        select: { postId: true },
      });
      if (submitted) {
        this.logger.debug(`Work ${postId} already verified at its submitted commit; skipping`);
        return;
      }
    }

    const source = selectVerificationSource({
      githubUrl: post.portfolio.githubUrl,
      docsUrl: post.portfolio.docsUrl,
      mediumUrl: post.portfolio.mediumUrl,
      dribbbleUrl: post.portfolio.dribbbleUrl,
      dribbbleProfileUrl: post.portfolio.dribbbleProfileUrl,
    });
    if (!source) {
      this.logger.debug(`Work ${postId} has no verifiable source; cannot publish`);
      await this.upsertUnverifiableNoSource(postId, post.authorId);
      return;
    }

    // The automatic run spends the same daily budget as a manual request, so
    // repeated edits cannot start runs past the cap (owner decision #9).
    if (!(await this.withinDailyLimit(post.authorId))) {
      await this.markDailyLimitReached(postId, post.authorId);
      return;
    }

    // One transaction: the `processing` row and the durable outbox record of the
    // request commit together. Previously a crash between the two left a row in
    // `processing` with nothing behind it, and the "already processing" guard
    // above then skipped every redelivery — the work stayed unverified forever.
    const requested = createDomainEvent('work.verification.requested', 'post', postId, null, {
      postId,
      authorId: post.authorId,
    });
    const started = await this.prisma.$transaction(async (tx) => {
      // Re-check under a per-work lock: a concurrent request may have started
      // a run, or finished the one-time run, since the checks above.
      if (await claimVerificationRun(tx, postId)) return false;
      await startVerificationRun(tx, postId, source);
      await this.dispatcher.record(tx, requested);
      return true;
    });
    if (!started) return;
    await this.dispatcher.emit(requested);
  }

  /**
   * The other URLs the author attached to this work — the comparison set for
   * Medium's cross-source arm. An article that links to the very repo/demo the
   * author independently claimed here is much harder to fake than a byline.
   */
  /** The Dribbble profile the author claims owns this work's shot. */
  private async dribbbleProfileUrl(postId: string): Promise<string | null> {
    const pf = await this.prisma.portfolio.findUnique({
      where: { postId },
      select: { dribbbleProfileUrl: true },
    });
    return pf?.dribbbleProfileUrl ?? null;
  }

  private async claimedWorkLinks(postId: string): Promise<string[]> {
    const pf = await this.prisma.portfolio.findUnique({
      where: { postId },
      select: { githubUrl: true, figmaUrl: true, youtubeUrl: true, docsUrl: true },
    });
    if (!pf) return [];
    return [pf.githubUrl, pf.figmaUrl, pf.youtubeUrl, pf.docsUrl].filter((u): u is string => !!u);
  }

  /**
   * Terminal `unverifiable` for a work with nothing to verify against. Written
   * outside `markTerminal` because there is no `processing` row to supersede —
   * this run never started.
   */
  /**
   * Charges one run to the author's `verification` budget. Fails open when the
   * cache Redis is down, the same policy the HTTP rate limiter applies.
   */
  private async withinDailyLimit(authorId: string): Promise<boolean> {
    try {
      const { allowed } = await this.rateLimiter.check(
        verificationLimitKey(authorId),
        VERIFICATION_DAILY_LIMIT.limit,
        VERIFICATION_DAILY_LIMIT.windowMs,
      );
      return allowed;
    } catch (err) {
      this.logger.warn(
        `Verification limit unavailable, allowing the run: ${(err as Error).message}`,
      );
      return true;
    }
  }

  /**
   * Over the daily cap: the run ends `failed` (not final), the work stays
   * private, and the author can request verification again later.
   */
  private async markDailyLimitReached(postId: string, authorId: string): Promise<void> {
    const marked = await this.prisma.$transaction(async (tx) => {
      // Same per-work lock as a run start: never overwrite a run in flight or
      // the final result of a submitted project.
      if (await claimVerificationRun(tx, postId)) return false;
      await tx.workVerification.upsert({
        where: { postId },
        create: {
          postId,
          status: 'failed',
          failureReason: VERIFICATION_LIMIT_REASON,
          completedAt: new Date(),
        },
        update: {
          status: 'failed',
          failureReason: VERIFICATION_LIMIT_REASON,
          confidence: null,
          workScore: null,
          completedAt: new Date(),
        },
      });
      return true;
    });
    if (!marked) return;
    await this.dispatcher.emit(
      createDomainEvent('work.verification.failed', 'post', postId, null, {
        postId,
        targetUserId: authorId,
        reason: VERIFICATION_LIMIT_REASON,
      }),
    );
  }

  private async upsertUnverifiableNoSource(postId: string, authorId: string): Promise<void> {
    const reason = 'no_verifiable_source';
    await this.prisma.workVerification.upsert({
      where: { postId },
      create: { postId, status: 'unverifiable', failureReason: reason, completedAt: new Date() },
      update: {
        status: 'unverifiable',
        failureReason: reason,
        sourceType: null,
        sourceRef: null,
        confidence: null,
        workScore: null,
        completedAt: new Date(),
      },
    });
    await this.dispatcher.emit(
      createDomainEvent('work.verification.failed', 'post', postId, null, {
        postId,
        targetUserId: authorId,
        reason,
      }),
    );
  }

  /**
   * BullMQ retries exhausted ⇒ mark the row failed (only the final attempt
   * persists; guarded by the `processing` filter so a later re-verify is never
   * clobbered).
   */
  @OnWorkerEvent('failed')
  async onFailed(job: Job<DomainEvent>, err?: Error): Promise<void> {
    if (job.name !== 'work.verification.requested') return;
    // Permanent failures were already recorded with their reason in handle().
    if (err instanceof SidecarPermanentError) return;
    const maxAttempts = job.opts.attempts ?? 1;
    if (job.attemptsMade < maxAttempts) return; // more retries pending
    const { postId, authorId } = (job.data.payload ?? {}) as {
      postId?: string;
      authorId?: string;
    };
    if (!postId) return;
    // The last attempt's reason (llm_unavailable, llm_rate_limited, ...);
    // 'sidecar_unavailable' when the sidecar itself could not be reached.
    await this.markTerminal(postId, 'failed', exhaustedReason(err), authorId ?? null);
  }

  private async callSidecar(path: string, body: unknown): Promise<Response> {
    try {
      return await fetch(`${this.config.get('AI_SERVICE_URL')}${path}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Service-Token': this.config.get('AI_SERVICE_TOKEN'),
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(SIDECAR_TIMEOUT_MS),
      });
    } catch (err) {
      // Network error / timeout ⇒ throw so BullMQ retries.
      throw new SidecarRetryableError('sidecar_unavailable', null, (err as Error).name);
    }
  }

  private async markTerminal(
    postId: string,
    status: 'failed' | 'unverifiable',
    reason: string,
    authorId: string | null,
  ): Promise<void> {
    const updated = await this.prisma.workVerification.updateMany({
      where: { postId, status: 'processing' },
      data: {
        status,
        failureReason: reason.slice(0, 200),
        completedAt: new Date(),
      },
    });
    if (updated.count === 0) return;
    await this.dispatcher.emit(
      createDomainEvent('work.verification.failed', 'post', postId, null, {
        postId,
        targetUserId: authorId,
        reason,
      }),
    );
  }

  private reasonOf(body: any, fallback: string): string {
    const r = body?.reason ?? body?.detail?.reason ?? body?.detail;
    return typeof r === 'string' ? r : fallback;
  }

  private async safeJson(res: Response): Promise<any> {
    try {
      return await res.json();
    } catch {
      return null;
    }
  }
}
