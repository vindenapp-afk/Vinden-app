import { Processor } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { Job } from 'bullmq';
import { QUEUES } from '../infra/queue/queues';
import { DomainEvent } from '../infra/events/event-envelope';
import { PrismaService } from '../infra/db/prisma.service';
import { generateId } from '../infra/db/id.helper';
import { IdempotentEventHandler } from '../infra/queue/idempotent-handler';

/**
 * Stage 3 / WS8.1 — keeps the `search_documents` FTS projection current. The
 * `tsv` column is GENERATED in Postgres, so this worker only writes title/body
 * (+ author/visibility mirror). Swapping to OpenSearch later changes only this
 * worker, per arch §4.5.
 *
 * Delete removes every projection row for the entity id regardless of the doc's
 * entity_type, because DELETE /posts/:id always emits `post.deleted` even when
 * the underlying row was indexed as a blog/portfolio.
 */
@Processor(QUEUES.SEARCH_INDEXER, { concurrency: 5 })
export class SearchIndexerWorker extends IdempotentEventHandler {
  private readonly logger = new Logger(SearchIndexerWorker.name);

  get consumerName() {
    return 'search-indexer-worker';
  }

  constructor(private readonly prisma: PrismaService) {
    super();
  }

  // Projection writes are upserts/deletes against current source state. They
  // are safe to replay, and must not be skipped by a pre-effect Redis claim.
  async process(job: Job<DomainEvent>): Promise<void> {
    await this.handle(job.data);
  }

  async handle(event: DomainEvent): Promise<void> {
    switch (event.type) {
      case 'post.published':
      case 'post.updated':
        return this.indexPost(event.entity_type, event.entity_id);
      case 'work.published':
        return this.indexPost('portfolio', event.entity_id);
      case 'post.deleted':
        await this.prisma.searchDocument.deleteMany({ where: { entityId: event.entity_id } });
        return;
      case 'user.created':
      case 'profile.updated':
      case 'user.deleted':
        return this.indexUser(event.entity_id);
      // Stage 8: company + job buckets. Company docs exist while live; job docs
      // exist ONLY while active (the seeker guarantee — draft/paused/closed/
      // deleted jobs are never discoverable). Both index methods re-read current
      // state so a redelivery / status drift resolves to the correct doc.
      case 'company.created':
      case 'company.updated':
        return this.indexCompany(event.entity_id);
      case 'company.deleted':
        await this.deleteCompanyDocs(event.entity_id);
        return;
      case 'job.published':
      case 'job.updated':
      case 'job.status_changed':
        return this.indexJob(event.entity_id);
      case 'job.deleted':
        await this.prisma.searchDocument.deleteMany({ where: { entityId: event.entity_id } });
        return;
      default:
        this.logger.debug(`search-indexer ignoring event type: ${event.type}`);
    }
  }

  /** Index a live company (name + tagline/description/tags/locations). */
  private async indexCompany(companyId: string) {
    const company = await this.prisma.company.findFirst({
      where: { id: companyId, deletedAt: null },
      include: { locations: true },
    });
    if (!company) {
      await this.prisma.searchDocument.deleteMany({ where: { entityId: companyId } });
      return;
    }
    const tags = (company.industryTags as string[]) ?? [];
    const body = [
      company.tagline,
      company.description,
      ...tags,
      ...company.locations.map((l) => l.location),
    ]
      .filter(Boolean)
      .join(' ');
    await this.upsert('company', companyId, {
      title: company.name,
      body: body || null,
      authorId: null,
      visibility: null,
    });
  }

  /**
   * Index a job ONLY while active; any other state (draft/paused/closed/deleted)
   * drops the doc. `author_id` = hiring contact (mirror convention).
   */
  private async indexJob(jobId: string) {
    const job = await this.prisma.job.findFirst({
      where: { id: jobId, deletedAt: null, status: 'active' },
      include: { company: { select: { name: true } }, skills: true, locations: true },
    });
    if (!job) {
      await this.prisma.searchDocument.deleteMany({ where: { entityId: jobId } });
      return;
    }
    const body = [
      ...job.skills.map((s) => s.skill),
      ...job.locations.map((l) => l.location),
      job.company?.name ?? null,
      (job.description ?? '').slice(0, 500),
    ]
      .filter(Boolean)
      .join(' ');
    await this.upsert('job', jobId, {
      title: job.roleTitle,
      body: body || null,
      authorId: job.hiringContactId,
      visibility: null,
    });
  }

  /** A deleted company drops its own doc AND every one of its jobs' docs (§0). */
  private async deleteCompanyDocs(companyId: string) {
    const jobs = await this.prisma.job.findMany({
      where: { companyId },
      select: { id: true },
    });
    const ids = [companyId, ...jobs.map((j) => j.id)];
    await this.prisma.searchDocument.deleteMany({ where: { entityId: { in: ids } } });
  }

  private async indexPost(entityType: string, postId: string) {
    const post = await this.prisma.post.findFirst({
      where: { id: postId, deletedAt: null, status: 'published' },
      include: { portfolio: true },
    });
    if (!post) {
      await this.prisma.searchDocument.deleteMany({ where: { entityId: postId } });
      return;
    }

    let title: string | null = null;
    let body: string | null = null;
    if (post.portfolio) {
      title = post.portfolio.title;
      body = post.portfolio.shortDescription;
    } else {
      body = post.contentText;
    }

    await this.upsert(entityType, postId, {
      title,
      body,
      authorId: post.authorId,
      visibility: post.visibility,
    });
  }

  private async indexUser(userId: string) {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, deletedAt: null },
      select: { username: true, firstName: true, lastName: true, headline: true },
    });
    if (!user) {
      await this.prisma.searchDocument.deleteMany({ where: { entityId: userId } });
      return;
    }
    const name = [user.firstName, user.lastName].filter(Boolean).join(' ');
    await this.upsert('user', userId, {
      title: name || user.username,
      body: [user.username, user.headline].filter(Boolean).join(' '),
      authorId: null,
      visibility: null,
    });
  }

  private async upsert(
    entityType: string,
    entityId: string,
    data: {
      title: string | null;
      body: string | null;
      authorId: string | null;
      visibility: string | null;
    },
  ) {
    await this.prisma.searchDocument.upsert({
      where: { entityType_entityId: { entityType, entityId } },
      create: { id: generateId(), entityType, entityId, ...data },
      update: { ...data },
    });
  }
}
