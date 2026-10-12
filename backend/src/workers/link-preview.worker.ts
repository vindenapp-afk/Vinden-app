import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { Job } from 'bullmq';
import { QUEUES } from '../lib/queue/queues';
import { PrismaService } from '../lib/db/prisma.service';
import { RealtimeEmitter } from '../modules/realtime/realtime-emitter.service';
import { assertPublicHttpUrl, guardedFetch } from '../lib/link-preview/ssrf';

interface LinkPreviewJob {
  messageId: string;
  url: string;
}

const MAX_REDIRECTS = 3;
const TIMEOUT_MS = 5000;
const MAX_BYTES = 512 * 1024;

export interface OgPreview {
  url: string;
  title?: string;
  description?: string;
  imageUrl?: string;
  siteName?: string;
}

/**
 * Link-preview worker (WS7.3). SSRF-guarded fetch of the first URL in a text
 * message → OG/meta tags into `messages.link_preview` → MESSAGE_UPDATED WS emit.
 * Failures are terminal-silent (no retry storms; the message stays preview-less).
 */
@Processor(QUEUES.LINK_PREVIEW, { concurrency: 3 })
export class LinkPreviewWorker extends WorkerHost {
  private readonly logger = new Logger(LinkPreviewWorker.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly emitter: RealtimeEmitter,
  ) {
    super();
  }

  private async participantIds(conversationId: string): Promise<string[]> {
    const rows = await this.prisma.conversationParticipant.findMany({
      where: { conversationId },
      select: { userId: true },
    });
    return rows.map((r) => r.userId);
  }

  async process(job: Job<LinkPreviewJob>): Promise<void> {
    const { messageId, url } = job.data;
    try {
      const html = await this.fetchGuarded(url);
      if (!html) return;
      const preview = this.parseOg(html, url);
      if (!preview.title && !preview.description && !preview.imageUrl) return;

      const message = await this.prisma.message.findUnique({
        where: { id: messageId },
        select: { conversationId: true, deletedScope: true },
      });
      if (!message || message.deletedScope === 'everyone') return;

      await this.prisma.message.update({
        where: { id: messageId },
        data: { linkPreview: preview as unknown as object },
      });

      const participants = await this.participantIds(message.conversationId);
      this.emitter.emitToUsers(participants, 'MESSAGE_UPDATED', {
        conversationId: message.conversationId,
        messageId,
        linkPreview: preview,
      });
    } catch (err) {
      this.logger.debug(`Link preview failed for ${url}: ${(err as Error).message}`);
    }
  }

  /** Fetch with per-hop SSRF re-validation, redirect cap, timeout, and byte cap. */
  private async fetchGuarded(startUrl: string): Promise<string | null> {
    let current = startUrl;
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      const url = await assertPublicHttpUrl(current); // re-validate every hop
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
      try {
        const res = await guardedFetch(url, {
          redirect: 'manual',
          signal: controller.signal,
          headers: { 'user-agent': 'HatchBot/1.0 (+link-preview)' },
        });

        if (res.status >= 300 && res.status < 400) {
          const location = res.headers.get('location');
          if (!location) return null;
          current = new URL(location, url).toString();
          continue;
        }
        if (!res.ok) return null;
        const ctype = res.headers.get('content-type') ?? '';
        if (!ctype.includes('text/html')) return null;
        return await this.readCapped(res);
      } finally {
        clearTimeout(timer);
      }
    }
    return null; // too many redirects
  }

  private async readCapped(res: Response): Promise<string | null> {
    if (!res.body) return null;
    const reader = res.body.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        total += value.length;
        if (total > MAX_BYTES) {
          await reader.cancel().catch(() => undefined);
          break;
        }
        chunks.push(value);
      }
    }
    return Buffer.concat(chunks.map((c) => Buffer.from(c))).toString('utf8');
  }

  private parseOg(html: string, url: string): OgPreview {
    const head = html.slice(0, MAX_BYTES);
    const meta = (prop: string): string | undefined => {
      const re = new RegExp(
        `<meta[^>]+(?:property|name)=["']${prop}["'][^>]*content=["']([^"']*)["']`,
        'i',
      );
      const alt = new RegExp(
        `<meta[^>]+content=["']([^"']*)["'][^>]*(?:property|name)=["']${prop}["']`,
        'i',
      );
      return head.match(re)?.[1] ?? head.match(alt)?.[1];
    };
    const titleTag = head.match(/<title[^>]*>([^<]*)<\/title>/i)?.[1];
    return {
      url,
      title: meta('og:title') ?? titleTag,
      description: meta('og:description') ?? meta('description'),
      imageUrl: meta('og:image'),
      siteName: meta('og:site_name'),
    };
  }
}
