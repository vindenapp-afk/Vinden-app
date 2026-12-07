import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Job } from 'bullmq';
import { Logger } from '@nestjs/common';
import { QUEUES } from '../lib/queue/queues';
import { DomainEvent } from '../lib/domain/events/event-envelope';

/**
 * Worker that processes media after successful upload (e.g., dimension extraction,
 * thumbnails, virus scanning).
 *
 * Consumes: media.uploaded events.
 */
@Processor(QUEUES.MEDIA_POSTPROC, {
  concurrency: 2,
})
export class MediaPostProcWorker extends WorkerHost {
  private readonly logger = new Logger(MediaPostProcWorker.name);

  async process(job: Job<DomainEvent>) {
    const event = job.data;

    // We only care about media.uploaded events
    if (event.type !== 'media.uploaded') {
      return;
    }

    this.logger.log(`Processing media post-proc for asset: ${event.entity_id}`);

    // STUB: Real implementation would download the file (or use S3 lambda triggers),
    // extract width/height for images, generate a thumbnail for videos, and check for malware.
    // For Phase 1, we just log that the asset is ready.

    return { processed: true, assetId: event.entity_id };
  }
}
