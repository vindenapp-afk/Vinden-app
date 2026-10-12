import { Processor, WorkerHost, InjectQueue } from '@nestjs/bullmq';
import { Job, Queue } from 'bullmq';
import { Logger } from '@nestjs/common';
import { QUEUES } from '../lib/queue/queues';
import { DomainEvent } from '../lib/domain';

@Processor(QUEUES.DOMAIN_EVENTS)
export class DispatcherWorker extends WorkerHost {
  private readonly logger = new Logger(DispatcherWorker.name);

  /**
   * Event routing table: maps domain event types to the downstream queues
   * that should receive a copy of the event.
   *
   * To add a new route, simply add the event type with its target queues.
   * If an event type is not listed here, it is silently ignored.
   */
  private registry = new Map<string, string[]>([
    // Identity events
    ['user.created', [QUEUES.NOTIFICATIONS, QUEUES.ACTIVITY_LOG, QUEUES.SEARCH_INDEXER]],
    ['user.deleted', [QUEUES.SEARCH_INDEXER]],
    ['user.updated', [QUEUES.ACTIVITY_LOG]],

    // Media events
    ['media.uploaded', [QUEUES.MEDIA_POSTPROC]],

    // Connection events
    ['connection.requested', [QUEUES.NOTIFICATIONS, QUEUES.ACTIVITY_LOG]],
    ['connection.accepted', [QUEUES.NOTIFICATIONS, QUEUES.ACTIVITY_LOG]],
    ['connection.removed', [QUEUES.ACTIVITY_LOG]],
    ['user.blocked', [QUEUES.ACTIVITY_LOG]],

    // Stage 2: Onboarding & Profile events (community.joined route lives in the
    // Stage 5 section below — it now also fans out to ANALYTICS).
    ['onboarding.completed', [QUEUES.ACTIVITY_LOG]],
    ['profile.updated', [QUEUES.ACTIVITY_LOG, QUEUES.SEARCH_INDEXER]],
    ['experience.added', [QUEUES.ACTIVITY_LOG]],
    ['user.topics_set', [QUEUES.ACTIVITY_LOG]],

    // Stage 3: Content lifecycle. Publishing notifies no single recipient in
    // MVP (mentions notify separately via mention.created) — activity + search only.
    // ANALYTICS is appended for the community rollup (worker no-ops for non-community posts).
    ['post.published', [QUEUES.ACTIVITY_LOG, QUEUES.SEARCH_INDEXER, QUEUES.ANALYTICS]],
    ['post.updated', [QUEUES.SEARCH_INDEXER]],
    ['post.deleted', [QUEUES.ACTIVITY_LOG, QUEUES.SEARCH_INDEXER]],
    ['blog.published', [QUEUES.ACTIVITY_LOG, QUEUES.SEARCH_INDEXER]],
    // Vinden V1 — the work-publish pair. `submitted` fires when the author
    // presses Publish and the post enters `pending_verification`: VERIFICATION
    // only, because nothing world-facing (activity, search, matching) may react
    // to a work that is not live. `published` is emitted BY VerificationWorker
    // once the report clears the threshold — it must NOT route back to
    // VERIFICATION or the pipeline would re-trigger itself on every pass.
    ['work.submitted', [QUEUES.VERIFICATION]],
    ['work.published', [QUEUES.ACTIVITY_LOG, QUEUES.SEARCH_INDEXER, QUEUES.MATCH_INDEX]],

    // Stage 3: Engagement — counter events ride POST_COUNTERS; social ones also notify.
    // ANALYTICS is appended for the community rollup (worker no-ops for non-community posts).
    [
      'post.liked',
      [QUEUES.NOTIFICATIONS, QUEUES.ACTIVITY_LOG, QUEUES.POST_COUNTERS, QUEUES.ANALYTICS],
    ],
    ['post.unliked', [QUEUES.POST_COUNTERS]],
    [
      'comment.added',
      [QUEUES.NOTIFICATIONS, QUEUES.ACTIVITY_LOG, QUEUES.POST_COUNTERS, QUEUES.ANALYTICS],
    ],
    ['comment.deleted', [QUEUES.POST_COUNTERS]],
    ['comment.liked', [QUEUES.NOTIFICATIONS, QUEUES.POST_COUNTERS]],
    ['comment.unliked', [QUEUES.POST_COUNTERS]],
    ['post.reposted', [QUEUES.NOTIFICATIONS, QUEUES.ACTIVITY_LOG, QUEUES.POST_COUNTERS]],
    ['post.unreposted', [QUEUES.POST_COUNTERS]],
    ['post.saved', [QUEUES.POST_COUNTERS]],
    ['post.unsaved', [QUEUES.POST_COUNTERS]],
    ['post.shared', [QUEUES.POST_COUNTERS]],
    ['mention.created', [QUEUES.NOTIFICATIONS]],

    // Stage 4: Messaging & Real-time. WS fan-out is in the request path; only
    // the async side effects ride queues here.
    ['message.sent', [QUEUES.PUSH]],
    ['message.deleted', []], // WS emit is in the request path; nothing async yet
    ['conversation.created', [QUEUES.NOTIFICATIONS, QUEUES.ACTIVITY_LOG]],
    ['conversation.member_added', [QUEUES.NOTIFICATIONS]],
    ['conversation.member_removed', []],

    // Stage 5: Communities (full module)
    ['community.created', [QUEUES.ACTIVITY_LOG, QUEUES.ANALYTICS]],
    ['community.updated', []],
    ['community.deleted', []],
    ['community.joined', [QUEUES.ACTIVITY_LOG, QUEUES.ANALYTICS]], // was ACTIVITY_LOG only
    ['community.left', [QUEUES.ANALYTICS]],
    ['community.member_removed', [QUEUES.ANALYTICS]],
    ['community.member_banned', [QUEUES.ANALYTICS]],
    ['community.member_unbanned', []],
    ['community.role_changed', [QUEUES.NOTIFICATIONS]],
    ['community.invite_sent', [QUEUES.NOTIFICATIONS]],
    ['community.invite_accepted', [QUEUES.NOTIFICATIONS]],
    ['community.invite_declined', []],
    ['community.join_requested', [QUEUES.NOTIFICATIONS]],
    ['community.join_approved', [QUEUES.NOTIFICATIONS]],
    ['community.join_declined', [QUEUES.NOTIFICATIONS]],
    ['comment.reported', []], // moderation reads the reports table; no async consumer (MVP)
    ['user.reported', []],

    // Stage 6: Events
    [
      'event.created',
      [QUEUES.NOTIFICATIONS, QUEUES.ACTIVITY_LOG, QUEUES.SEARCH_INDEXER, QUEUES.ANALYTICS],
    ],
    ['event.updated', [QUEUES.NOTIFICATIONS, QUEUES.SEARCH_INDEXER]],
    ['event.cancelled', [QUEUES.NOTIFICATIONS, QUEUES.SEARCH_INDEXER]],
    ['event.rsvp', [QUEUES.NOTIFICATIONS, QUEUES.ACTIVITY_LOG, QUEUES.ANALYTICS]],
    ['event.withdrawn', []], // net attendance lives on the event row; daily analytics are gross
    ['event.reminder', [QUEUES.NOTIFICATIONS]],
    ['event.reported', []], // moderation reads the reports table (MVP, same as comment.reported)

    // Stage 7: Jobs & ATS
    ['application.submitted', [QUEUES.ATS, QUEUES.NOTIFICATIONS]],
    // Stage 8 flip: notifications (follower fan-out) + search indexing. Company
    // analytics deliberately omitted (§0, Appendix C #13 — read-time COUNTs).
    ['job.published', [QUEUES.NOTIFICATIONS, QUEUES.SEARCH_INDEXER, QUEUES.MATCH_INDEX]],
    ['job.saved', []], // private bookmark (§0)
    ['job.reported', []], // moderation reads the reports table (MVP)
    ['resume.uploaded', [QUEUES.RESUME_PARSE]],
    // MATCH_INDEX: parsed keywords feed the seeker's job-match profile.
    ['resume.parsed', [QUEUES.MATCH_INDEX]], // client polls; optional notification is Appendix C #12
    ['resume.parse_failed', []],

    // Stage 8: Company & Recruiter Panel (no new queues, no new injections)
    ['company.created', [QUEUES.ACTIVITY_LOG, QUEUES.SEARCH_INDEXER]],
    ['company.updated', [QUEUES.SEARCH_INDEXER]],
    ['company.deleted', [QUEUES.SEARCH_INDEXER]], // drops the doc (+ its jobs' docs)
    ['company.followed', [QUEUES.ACTIVITY_LOG]], // no notify (§0); counter is in the request path
    ['company.reported', []], // moderation reads the reports table (MVP)
    ['job.updated', [QUEUES.NOTIFICATIONS, QUEUES.SEARCH_INDEXER, QUEUES.MATCH_INDEX]],
    ['job.status_changed', [QUEUES.SEARCH_INDEXER, QUEUES.MATCH_INDEX]], // active→index, paused/closed→drop; no notify (§0)
    ['job.deleted', [QUEUES.NOTIFICATIONS, QUEUES.SEARCH_INDEXER]],
    ['application.status_changed', [QUEUES.NOTIFICATIONS]], // NO activity log — §15.2 privacy (§0)
    ['interview.scheduled', [QUEUES.NOTIFICATIONS]],
    ['interview.cancelled', [QUEUES.NOTIFICATIONS]],

    // Stage 9: Work Section. No new queues/injections — every consumer is an
    // existing worker gaining arms. work.viewed is deliberately NOT on the bus
    // (engagement capture is direct-insert; §0 capture row).
    ['work.vouched', [QUEUES.NOTIFICATIONS, QUEUES.ACTIVITY_LOG, QUEUES.POST_COUNTERS]],
    ['work.vouch_withdrawn', [QUEUES.POST_COUNTERS]],
    ['work.shared_to_community', [QUEUES.ACTIVITY_LOG]],
    ['work.intent_set', []], // typed + emitted, no V1 consumer (job.published→[] precedent)
    ['work.recruiter_viewed', [QUEUES.NOTIFICATIONS]],

    // Stage 10: account data export. export_ready is emitted actor-less by the
    // ExportWorker so the fan-out skip-own-action rule doesn't drop it.
    ['account.export_requested', [QUEUES.EXPORTS]],
    ['account.export_ready', [QUEUES.NOTIFICATIONS]],

    // Vinden V1: proof-of-work verification (WS4). completed is emitted
    // actor-less by the VerificationWorker (the export_ready precedent).
    ['work.verification.requested', [QUEUES.VERIFICATION]],
    // MATCH_INDEX: verified skills are the strongest job-matching signal.
    ['work.verification.completed', [QUEUES.NOTIFICATIONS, QUEUES.MATCH_INDEX]],
    // A failed/unverifiable run leaves the work UNPUBLISHED, so silence is not
    // an option any more — the owner is notified to fix the source and retry.
    ['work.verification.failed', [QUEUES.NOTIFICATIONS]],

    // Test event (kept for integration testing)
    ['sample.test_event', [QUEUES.NOTIFICATIONS]],
  ]);

  constructor(
    @InjectQueue(QUEUES.NOTIFICATIONS) private notificationsQueue: Queue,
    @InjectQueue(QUEUES.MEDIA_POSTPROC) private mediaPostProcQueue: Queue,
    @InjectQueue(QUEUES.ACTIVITY_LOG) private activityLogQueue: Queue,
    @InjectQueue(QUEUES.SEARCH_INDEXER) private searchIndexerQueue: Queue,
    @InjectQueue(QUEUES.POST_COUNTERS) private postCountersQueue: Queue,
    @InjectQueue(QUEUES.PUSH) private pushQueue: Queue,
    @InjectQueue(QUEUES.ANALYTICS) private analyticsQueue: Queue,
    // Stage 7: the first stage to actually consume the reserved ATS queue.
    @InjectQueue(QUEUES.ATS) private atsQueue: Queue,
    @InjectQueue(QUEUES.RESUME_PARSE) private resumeParseQueue: Queue,
    @InjectQueue(QUEUES.EXPORTS) private exportsQueue: Queue,
    @InjectQueue(QUEUES.VERIFICATION) private verificationQueue: Queue,
    // Job matching. MUST also be added to getQueue() below — a queue in the
    // routing table with no handle here is silently dropped with a warning.
    @InjectQueue(QUEUES.MATCH_INDEX) private matchIndexQueue: Queue,
  ) {
    super();
  }

  private getQueue(name: string): Queue | undefined {
    switch (name) {
      case QUEUES.NOTIFICATIONS:
        return this.notificationsQueue;
      case QUEUES.MEDIA_POSTPROC:
        return this.mediaPostProcQueue;
      case QUEUES.ACTIVITY_LOG:
        return this.activityLogQueue;
      case QUEUES.SEARCH_INDEXER:
        return this.searchIndexerQueue;
      case QUEUES.POST_COUNTERS:
        return this.postCountersQueue;
      case QUEUES.PUSH:
        return this.pushQueue;
      case QUEUES.ANALYTICS:
        return this.analyticsQueue;
      case QUEUES.ATS:
        return this.atsQueue;
      case QUEUES.RESUME_PARSE:
        return this.resumeParseQueue;
      case QUEUES.EXPORTS:
        return this.exportsQueue;
      case QUEUES.VERIFICATION:
        return this.verificationQueue;
      case QUEUES.MATCH_INDEX:
        return this.matchIndexQueue;
      default:
        return undefined;
    }
  }

  async process(job: Job<DomainEvent>): Promise<void> {
    const consumers = this.registry.get(job.data.type) ?? [];

    if (consumers.length === 0) {
      this.logger.debug(`No consumers registered for event type: ${job.data.type}`);
      return;
    }

    for (const queueName of consumers) {
      const queue = this.getQueue(queueName);
      if (queue) {
        await queue.add(job.data.type, job.data, {
          jobId: `${job.data.event_id}-${queueName}`,
        });
      } else {
        this.logger.warn(`Queue not found for consumer: ${queueName}`);
      }
    }
  }
}
