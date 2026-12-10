import { Processor, OnWorkerEvent } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { Job } from 'bullmq';
import { QUEUES } from '../infra/queue/queues';
import { DomainEvent } from '../infra/events/event-envelope';
import { PrismaService } from '../infra/db/prisma.service';
import { StorageService } from '../infra/storage/storage.service';
import { HatchConfigService } from '../infra/config/config.service';
import { EventDispatcher } from '../infra/queue/event-dispatcher.service';
import { createDomainEvent } from '../infra/events/event-factory';
import { IdempotentEventHandler } from '../infra/queue/idempotent-handler';
import { classifySidecarFailure, SidecarPermanentError } from '../domain/verification/sidecar-failures';

// Download (small presigned file) + at most two LLM calls (one corrective
// re-ask) of the sidecar's 20 s per-call timeout (ai-service llm_timeout_s).
const SIDECAR_TIMEOUT_MS = 60_000;
const MAX_KEYWORDS = 10;

/**
 * Stage 7 (WS8.2) — résumé-parse pipeline worker. Consumes `resume.uploaded`,
 * presigns a short-lived download URL, hands it to the stateless FastAPI sidecar,
 * re-validates the returned keywords Nest-side (never trust another service's
 * output blindly) and writes them. The WHERE on `resume_media_id` is a
 * last-write-wins supersession guard: a newer upload's row can never be
 * overwritten by a stale parse. Terminal sidecar 422s fail without retry; network
 * / 5xx failures throw so BullMQ retries (RESUME_PARSE queue: 3 attempts, backoff).
 */
@Processor(QUEUES.RESUME_PARSE, { concurrency: 3 })
export class ResumeParseWorker extends IdempotentEventHandler {
  private readonly logger = new Logger(ResumeParseWorker.name);

  get consumerName() {
    return 'resume-parse';
  }

  constructor(
    private prisma: PrismaService,
    private storage: StorageService,
    private config: HatchConfigService,
    private dispatcher: EventDispatcher,
  ) {
    super();
  }

  async process(job: Job<DomainEvent>): Promise<void> {
    // SQL state and the outbox commit together; a stale Redis claim must not
    // suppress recovery after the process dies before that commit.
    await this.handle(job.data);
  }

  async handle(event: DomainEvent): Promise<void> {
    if (event.type !== 'resume.uploaded') return;
    const { userId, resumeMediaId } = (event.payload ?? {}) as {
      userId?: string;
      resumeMediaId?: string;
    };
    if (!userId || !resumeMediaId) return;

    // Supersession guard: a newer upload may already have replaced this row.
    const resume = await this.prisma.candidateResume.findUnique({ where: { userId } });
    if (!resume || resume.resumeMediaId !== resumeMediaId) {
      this.logger.debug(`Résumé for ${userId} superseded; skipping parse`);
      return;
    }
    if (resume.status !== 'processing') return;

    const media = await this.prisma.mediaAsset.findUnique({
      where: { id: resumeMediaId },
      select: { storageKey: true, contentType: true },
    });
    if (!media) {
      await this.markFailed(userId, resumeMediaId, 'media_missing');
      return;
    }

    const fileUrl = await this.storage.generatePresignedGetUrl(media.storageKey, 300);

    let res: Response;
    try {
      res = await fetch(`${this.config.get('AI_SERVICE_URL')}/v1/resume/parse`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Service-Token': this.config.get('AI_SERVICE_TOKEN'),
        },
        body: JSON.stringify({ file_url: fileUrl, content_type: media.contentType }),
        signal: AbortSignal.timeout(SIDECAR_TIMEOUT_MS),
      });
    } catch (err) {
      // Network error / timeout ⇒ throw so BullMQ retries.
      throw new Error(`resume-service unreachable: ${(err as Error).message}`);
    }

    if (res.status === 422) {
      // Unreadable / unsupported / too-little-text ⇒ terminal, no retry.
      const body = await this.safeJson(res);
      await this.markFailed(userId, resumeMediaId, this.reasonOf(body, 'unparseable'));
      return;
    }
    if (!res.ok) {
      // Provider configuration errors (key rejected, model missing) and
      // rejected requests cannot succeed on retry: record and stop (the same
      // taxonomy as verification, domain/verification/sidecar-failures.ts).
      const failure = classifySidecarFailure(res.status, await this.safeJson(res), res.headers.get('retry-after'));
      if (failure.decision === 'provider_config' || failure.decision === 'permanent') {
        // The stored reason is shown to the user verbatim (mobile), so it
        // stays the existing 'service_unavailable'; the cause goes to the log.
        this.logger.warn(`Résumé parse for ${userId} failed permanently: ${failure.reason}; not retried`);
        await this.markFailed(userId, resumeMediaId, 'service_unavailable');
        throw new SidecarPermanentError(failure.reason);
      }
      // 5xx / Groq-side failure ⇒ throw so BullMQ retries.
      throw new Error(`resume-service returned ${res.status} (${failure.reason})`);
    }

    const body = await this.safeJson(res);
    const keywords = this.normalizeKeywords((body?.keywords as unknown[]) ?? []);
    const suggestions = this.normalizeSuggestions(body?.profile);

    await this.prisma.$transaction(async (tx) => {
      const updated = await tx.candidateResume.updateMany({
        where: { userId, resumeMediaId, status: 'processing' },
        data: {
          keywords,
          suggestions,
          status: 'ready',
          failureReason: null,
          parsedAt: new Date(),
        },
      });
      if (updated.count === 0) {
        this.logger.debug(`Résumé for ${userId} superseded during parse; keywords dropped`);
        return;
      }
      await this.dispatcher.record(
        tx,
        createDomainEvent('resume.parsed', 'user', userId, userId, {
          userId,
          keywordCount: keywords.length,
        }),
      );
    });
  }

  /**
   * BullMQ retries are exhausted ⇒ mark the row failed. Fires on every failed
   * attempt; only the final one persists (attemptsMade counts the attempt that
   * just failed). Guarded by the supersession WHERE + a `processing` filter so a
   * later successful re-upload is never clobbered.
   */
  @OnWorkerEvent('failed')
  async onFailed(job: Job<DomainEvent>, err?: Error): Promise<void> {
    if (job.name !== 'resume.uploaded') return;
    if (err instanceof SidecarPermanentError) return; // recorded in handle()
    const maxAttempts = job.opts.attempts ?? 1;
    if (job.attemptsMade < maxAttempts) return; // more retries pending
    const { userId, resumeMediaId } = (job.data.payload ?? {}) as {
      userId?: string;
      resumeMediaId?: string;
    };
    if (!userId || !resumeMediaId) return;
    await this.markFailed(userId, resumeMediaId, 'service_unavailable');
  }

  private async markFailed(userId: string, resumeMediaId: string, reason: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const updated = await tx.candidateResume.updateMany({
        where: { userId, resumeMediaId, status: 'processing' },
        data: { status: 'failed', failureReason: reason.slice(0, 200), keywords: [] },
      });
      if (updated.count === 0) return;
      await this.dispatcher.record(
        tx,
        createDomainEvent('resume.parse_failed', 'user', userId, userId, { userId, reason }),
      );
    });
  }

  /**
   * Re-validate the sidecar's form-fill hints Nest-side (same rule as keywords:
   * never trust another service's output). Caps mirror putPreferencesSchema, so
   * a suggestion the client submits verbatim can't 422. Any bad field is
   * dropped rather than failing the parse — these are optional conveniences.
   */
  private normalizeSuggestions(raw: unknown): {
    role?: string;
    location?: string;
    yearsExperience?: number;
  } {
    if (!raw || typeof raw !== 'object') return {};
    const p = raw as { role?: unknown; location?: unknown; years_experience?: unknown };
    const out: { role?: string; location?: string; yearsExperience?: number } = {};

    const text = (v: unknown, max: number): string | undefined => {
      if (typeof v !== 'string') return undefined;
      const s = v.trim().replace(/\s+/g, ' ');
      return s ? s.slice(0, max) : undefined;
    };
    const role = text(p.role, 120);
    if (role) out.role = role;
    const location = text(p.location, 120);
    if (location) out.location = location;

    const years = typeof p.years_experience === 'number' ? Math.trunc(p.years_experience) : NaN;
    if (Number.isFinite(years) && years >= 0 && years <= 60) out.yearsExperience = years;

    return out;
  }

  private normalizeKeywords(raw: unknown[]): string[] {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const k of raw) {
      if (typeof k !== 'string') continue;
      const n = k.trim().toLowerCase();
      if (!n || n.length > 60 || seen.has(n)) continue;
      seen.add(n);
      out.push(n);
      if (out.length >= MAX_KEYWORDS) break;
    }
    return out;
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
