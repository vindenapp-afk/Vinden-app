import { Injectable, UnprocessableEntityException } from '@nestjs/common';
import { PrismaService } from '../../infra/db/prisma.service';
import { StorageService } from '../../infra/storage/storage.service';
import { EventDispatcher } from '../../infra/queue/event-dispatcher.service';
import { createDomainEvent } from '../../infra/events/event-factory';
import { PutResumeDto } from './schemas/job.schema';

/**
 * Stage 7 (WS5.0) — the candidate's single profile résumé (userId PK). Upload
 * gates apply. Replacing the résumé re-runs the whole parse (status→processing,
 * keywords cleared) so a stale keyword set can never linger. GET returns a
 * short-lived download presign — résumés are private, never a CDN URL.
 */
@Injectable()
export class ResumeService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly dispatcher: EventDispatcher,
  ) {}

  async put(userId: string, dto: PutResumeDto) {
    const media = await this.prisma.mediaAsset.findUnique({
      where: { id: dto.resumeMediaId },
      select: { ownerUserId: true, kind: true, status: true },
    });
    if (!media || media.ownerUserId !== userId) {
      throw new UnprocessableEntityException('resume_media_not_found');
    }
    if (media.kind !== 'resume') {
      throw new UnprocessableEntityException('resume_media_wrong_kind');
    }
    if (media.status !== 'ready') {
      throw new UnprocessableEntityException('resume_media_not_ready');
    }

    await this.prisma.candidateResume.upsert({
      where: { userId },
      create: {
        userId,
        resumeMediaId: dto.resumeMediaId,
        status: 'processing',
        keywords: [],
      },
      update: {
        resumeMediaId: dto.resumeMediaId,
        status: 'processing',
        keywords: [],
        failureReason: null,
        parsedAt: null,
      },
    });

    await this.dispatcher.emit(
      createDomainEvent('resume.uploaded', 'user', userId, userId, {
        userId,
        resumeMediaId: dto.resumeMediaId,
      }),
    );

    return this.get(userId);
  }

  async get(userId: string) {
    const row = await this.prisma.candidateResume.findUnique({ where: { userId } });
    if (!row) return { uploaded: false };

    const media = await this.prisma.mediaAsset.findUnique({
      where: { id: row.resumeMediaId },
      select: { storageKey: true },
    });
    const fileUrl = media
      ? await this.storage.generatePresignedGetUrl(media.storageKey, 300)
      : null;

    return {
      uploaded: true,
      resumeMediaId: row.resumeMediaId,
      fileUrl,
      status: row.status,
      keywords: row.keywords as string[],
      // Form-fill hints for Job Preferences — suggestions, not saved settings.
      suggestions: (row.suggestions ?? {}) as {
        role?: string;
        location?: string;
        yearsExperience?: number;
      },
      failureReason: row.failureReason,
      parsedAt: row.parsedAt,
    };
  }
}
