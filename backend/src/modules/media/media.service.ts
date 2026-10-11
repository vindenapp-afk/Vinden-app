import {
  Injectable,
  BadRequestException,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { StorageService } from '../../lib/storage/storage.service';
import { PrismaService } from '../../lib/db/prisma.service';
import { EventDispatcher } from '../../lib/queue/event-dispatcher.service';
import { generateId } from '../../lib/db/id.helper';
import { createDomainEvent } from '../../lib/domain/events/event-factory';
import { MediaKind, MediaStatus } from '@prisma/client';

export interface MediaCap {
  maxBytes: number;
  allowedTypes: string[];
}

export const MEDIA_CAPS: Record<MediaKind, MediaCap> = {
  avatar: { maxBytes: 5_000_000, allowedTypes: ['image/jpeg', 'image/png', 'image/webp'] },
  cover_image: { maxBytes: 10_000_000, allowedTypes: ['image/jpeg', 'image/png', 'image/webp'] },
  post_media: {
    maxBytes: 50_000_000,
    allowedTypes: ['image/jpeg', 'image/png', 'image/webp', 'video/mp4'],
  },
  event_poster: { maxBytes: 10_000_000, allowedTypes: ['image/jpeg', 'image/png', 'image/webp'] },
  company_banner: { maxBytes: 10_000_000, allowedTypes: ['image/jpeg', 'image/png', 'image/webp'] },
  company_logo: {
    maxBytes: 5_000_000,
    allowedTypes: ['image/jpeg', 'image/png', 'image/webp', 'image/svg+xml'],
  },
  chat_image: { maxBytes: 20_000_000, allowedTypes: ['image/jpeg', 'image/png', 'image/webp'] },
  chat_audio: {
    maxBytes: 25_000_000,
    allowedTypes: ['audio/mpeg', 'audio/aac', 'audio/wav', 'audio/ogg'],
  },
  chat_document: {
    maxBytes: 50_000_000,
    allowedTypes: [
      'application/pdf',
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      // PPTX — verifiable work attachment (vinden)
      'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    ],
  },
  resume: {
    maxBytes: 10_000_000,
    allowedTypes: [
      'application/pdf',
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    ],
  },
  community_icon: { maxBytes: 5_000_000, allowedTypes: ['image/jpeg', 'image/png', 'image/webp'] },
  community_cover: {
    maxBytes: 10_000_000,
    allowedTypes: ['image/jpeg', 'image/png', 'image/webp'],
  },
};

@Injectable()
export class MediaService {
  private readonly logger = new Logger(MediaService.name);

  constructor(
    private storage: StorageService,
    private prisma: PrismaService,
    private eventDispatcher: EventDispatcher,
  ) {}

  async generatePresignedUrl(
    userId: string,
    kind: MediaKind,
    contentType: string,
    byteSize: number,
  ) {
    // 1. Validate caps
    const cap = MEDIA_CAPS[kind];
    if (byteSize > cap.maxBytes) {
      throw new BadRequestException(
        `File size exceeds maximum of ${cap.maxBytes} bytes for ${kind}`,
      );
    }
    if (!cap.allowedTypes.includes(contentType)) {
      throw new BadRequestException(`Content type ${contentType} not allowed for ${kind}`);
    }

    // 2. Generate key and URL
    const mediaId = generateId();
    // Path structure: kind/userId/mediaId.ext
    const ext = contentType.split('/')[1] || 'bin';
    const storageKey = `${kind}/${userId}/${mediaId}.${ext}`;

    const uploadUrl = await this.storage.generatePresignedPutUrl(storageKey, contentType);
    const cdnUrl = this.storage.getCdnUrl(storageKey);

    // 3. Create pending DB record
    await this.prisma.mediaAsset.create({
      data: {
        id: mediaId,
        ownerUserId: userId,
        kind,
        storageKey,
        cdnUrl,
        contentType,
        byteSize,
        status: MediaStatus.pending,
      },
    });

    this.logger.debug(`Generated presigned URL for ${mediaId} (${kind})`);
    return { mediaId, uploadUrl, cdnUrl };
  }

  async completeUpload(userId: string, mediaId: string) {
    // 1. Get record
    const asset = await this.prisma.mediaAsset.findUnique({
      where: { id: mediaId },
    });

    if (!asset) {
      throw new BadRequestException('Media asset not found');
    }
    if (asset.ownerUserId !== userId) {
      throw new BadRequestException('Not owner of this media asset');
    }
    if (asset.status === MediaStatus.failed) {
      throw new BadRequestException('This upload failed validation. Start a new upload.');
    }
    if (asset.status !== MediaStatus.pending) {
      return { cdnUrl: asset.cdnUrl }; // already complete
    }

    // 2. Server re-validation via headObject
    let metadata: Awaited<ReturnType<StorageService['headObject']>>;
    try {
      metadata = await this.storage.headObject(asset.storageKey);
    } catch (err) {
      // Storage could not be checked (unreachable / timed out). The asset stays
      // `pending`, so the client can simply retry — say so, instead of claiming
      // the object is missing.
      this.logger.warn(`completeUpload ${mediaId}: storage unavailable (${(err as Error).name})`);
      throw new ServiceUnavailableException(
        'Storage is temporarily unavailable. Your upload was kept — try again in a moment.',
      );
    }
    if (!metadata) {
      throw new BadRequestException('Object not found in storage bucket');
    }

    // Validate content-type matches what was promised. Size is allowed to
    // differ: mobile image pickers report a fileSize before compression
    // (quality < 1.0), so the actual uploaded bytes can be smaller.
    this.logger.debug(
      `completeUpload ${mediaId}: expected ${asset.contentType} / ${asset.byteSize}B, ` +
        `got ${metadata.contentType} / ${metadata.contentLength}B`,
    );
    if (metadata.contentType !== asset.contentType) {
      await this.rejectUploadedObject(mediaId, asset.storageKey);
      throw new BadRequestException('Uploaded object content type does not match presign request');
    }
    if (metadata.contentLength <= 0 || metadata.contentLength > MEDIA_CAPS[asset.kind].maxBytes) {
      await this.rejectUploadedObject(mediaId, asset.storageKey);
      throw new BadRequestException('Uploaded object size is outside the allowed range');
    }

    // Update the record with the actual byte size from storage.
    if (metadata.contentLength !== asset.byteSize) {
      await this.prisma.mediaAsset.update({
        where: { id: mediaId },
        data: { byteSize: metadata.contentLength },
      });
    }

    // Enqueue before acknowledging readiness. If enqueue fails, completion
    // remains retryable; concurrent/crashed retries use the same event/job ID.
    await this.eventDispatcher.emit({
      ...createDomainEvent('media.uploaded', 'media_asset', mediaId, userId, {
        kind: asset.kind,
        storageKey: asset.storageKey,
      }),
      event_id: mediaId,
    });
    await this.prisma.mediaAsset.update({
      where: { id: mediaId },
      data: { status: MediaStatus.ready },
    });

    return { cdnUrl: asset.cdnUrl };
  }

  /**
   * The presigned PUT cannot bind a size (mobile pickers report pre-compression
   * sizes), so an oversized or mistyped object can land in the bucket. Mark the
   * asset failed and delete the object so rejected bytes do not accrue storage
   * cost. Deletion is best-effort: the failed row already blocks reuse.
   */
  private async rejectUploadedObject(mediaId: string, storageKey: string): Promise<void> {
    await this.prisma.mediaAsset.update({
      where: { id: mediaId },
      data: { status: MediaStatus.failed },
    });
    try {
      await this.storage.deleteObject(storageKey);
    } catch (error) {
      this.logger.warn(`Could not delete rejected upload ${mediaId}: ${(error as Error).message}`);
    }
  }
}
