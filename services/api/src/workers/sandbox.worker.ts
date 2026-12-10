import { Processor } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { Job } from 'bullmq';
import { Prisma } from '@prisma/client';
import { QUEUES } from '../infra/queue/queues';
import { DomainEvent } from '../infra/events/event-envelope';
import { PrismaService } from '../infra/db/prisma.service';
import { HatchConfigService } from '../infra/config/config.service';
import { IdempotentEventHandler } from '../infra/queue/idempotent-handler';
import { generateId } from '../infra/db/id.helper';
import { GithubService } from '../domain/github';
import { DomainException } from '../common/exceptions/domain.exception';

const RUNNER_TIMEOUT_MS = 15 * 60_000;

interface RunnerResult {
  status: 'completed' | 'unsupported' | 'error';
  reason?: string;
  stack?: string;
  buildOk?: boolean;
  testsPassed?: number;
  testsFailed?: number;
  timedOut?: boolean;
  logExcerpt?: string;
  durationsMs?: Record<string, number>;
}

/**
 * Sandbox verification PROTOTYPE (SANDBOX_ENABLED, off by default). Sends the
 * submitted commit to the sandbox-runner with the author's GitHub token (the
 * runner downloads the tarball; the token never enters a job container) and
 * records the result. A runner that is busy or down is retried by BullMQ; a
 * finished run, even a failing build, is a result and is never retried.
 */
@Processor(QUEUES.SANDBOX, { concurrency: 1 })
export class SandboxWorker extends IdempotentEventHandler {
  private readonly logger = new Logger(SandboxWorker.name);

  get consumerName() {
    return 'sandbox';
  }

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: HatchConfigService,
    private readonly github: GithubService,
  ) {
    super();
  }

  async handle(event: DomainEvent, _job?: Job<DomainEvent>): Promise<void> {
    if (event.type !== 'work.sandbox.requested' || !this.config.get('SANDBOX_ENABLED')) return;
    const { postId, authorId } = (event.payload ?? {}) as { postId?: string; authorId?: string };
    if (!postId || !authorId) return;
    const submission = await this.prisma.workSubmission.findUnique({
      where: { postId },
      select: { repoUrl: true, commitSha: true },
    });
    if (!submission) return;

    let token: string | null = null;
    try {
      token = await this.github.getAccessToken(authorId);
    } catch (e) {
      if (e instanceof DomainException && e.code === 'github_unavailable') throw e; // retry later
      // No usable token: public repositories still work without one.
    }

    let result: RunnerResult;
    try {
      const res = await fetch(`${this.config.get('SANDBOX_RUNNER_URL')}/run`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-service-token': this.config.get('SANDBOX_SERVICE_TOKEN'),
        },
        body: JSON.stringify({
          repo_url: submission.repoUrl,
          commit_sha: submission.commitSha,
          ...(token ? { token } : {}),
        }),
        signal: AbortSignal.timeout(RUNNER_TIMEOUT_MS),
      });
      if (res.status === 503 || res.status >= 500)
        throw new Error(`sandbox runner http ${res.status}`);
      result = (await res.json()) as RunnerResult;
    } catch (e) {
      this.logger.warn(
        `sandbox run for ${postId} not done yet: ${e instanceof Error ? e.message : e}`,
      );
      throw e; // BullMQ retries
    }

    await this.prisma.sandboxRun.create({
      data: {
        id: generateId(),
        postId,
        commitSha: submission.commitSha,
        status: result.status,
        reason: result.reason?.slice(0, 60) ?? null,
        stack: result.stack ?? null,
        buildOk: result.buildOk ?? null,
        testsPassed: result.testsPassed ?? null,
        testsFailed: result.testsFailed ?? null,
        timedOut: result.timedOut ?? null,
        logExcerpt: result.logExcerpt?.slice(0, 4000) ?? null,
        durations: (result.durationsMs ?? null) as Prisma.InputJsonValue,
      },
    });
    this.logger.log(
      `sandbox run post=${postId} status=${result.status} passed=${result.testsPassed} failed=${result.testsFailed}`,
    );
  }
}
