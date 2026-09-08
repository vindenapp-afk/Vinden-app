import { Injectable, Logger, BadRequestException } from '@nestjs/common';
import { Webhook } from 'svix';
import { HatchConfigService } from '../../lib/config/config.service';
import { PrismaService } from '../../lib/db/prisma.service';
import { EventDispatcher } from '../../lib/queue/event-dispatcher.service';
import { createDomainEvent } from '../../lib/domain/events/event-factory';
import { generateId } from '../../lib/db/id.helper';
import { clerkWebhookUserDataSchema } from './schemas/auth.schema';
import { IdentityProvider } from '@prisma/client';

interface SvixHeaders {
  'svix-id': string;
  'svix-timestamp': string;
  'svix-signature': string;
}

interface WebhookEvent {
  type: string;
  data: unknown;
}

/**
 * Handles Clerk webhook events to sync user data into our database.
 * Uses Svix signature verification to ensure webhook authenticity.
 *
 * Webhook events handled:
 * - user.created  → Create user + identity rows, emit user.created domain event
 * - user.updated  → Update user fields
 * - user.deleted  → Mark account as pending_deletion
 */
@Injectable()
export class WebhookService {
  private readonly logger = new Logger(WebhookService.name);

  constructor(
    private config: HatchConfigService,
    private prisma: PrismaService,
    private eventDispatcher: EventDispatcher,
  ) {}

  async handleWebhook(rawBody: string | Buffer, headers: SvixHeaders) {
    // 1. Verify Svix signature
    let evt: WebhookEvent;
    try {
      const wh = new Webhook(this.config.get('CLERK_WEBHOOK_SECRET'));
      evt = wh.verify(
        typeof rawBody === 'string' ? rawBody : rawBody.toString('utf8'),
        headers,
      ) as WebhookEvent;
    } catch (err) {
      this.logger.warn(`Webhook signature verification failed: ${(err as Error).message}`);
      throw new BadRequestException('Invalid webhook signature');
    }

    this.logger.log(`Processing webhook event: ${evt.type}`);

    // 2. Route by event type
    switch (evt.type) {
      case 'user.created':
        await this.handleUserCreated(evt.data);
        break;
      case 'user.updated':
        await this.handleUserUpdated(evt.data);
        break;
      case 'user.deleted':
        await this.handleUserDeleted(evt.data);
        break;
      default:
        this.logger.debug(`Ignoring unhandled webhook event type: ${evt.type}`);
        break;
    }

    return { received: true };
  }

  private async handleUserCreated(rawData: unknown) {
    const data = clerkWebhookUserDataSchema.parse(rawData);
    const clerkId = data.id;
    const email = data.email_addresses[0]?.email_address ?? null;
    const firstName = data.first_name ?? null;
    const lastName = data.last_name ?? null;
    const avatarUrl = data.image_url ?? null;

    // Upsert user (idempotent — webhook may redeliver)
    const user = await this.prisma.user.upsert({
      where: { clerkId },
      create: {
        id: generateId(),
        clerkId,
        primaryEmail: email,
        firstName,
        lastName,
        avatarUrl,
        accountStatus: 'pending_onboarding',
        isOnboardingComplete: false,
        onboardingStep: 0,
      },
      update: {
        primaryEmail: email,
        firstName,
        lastName,
        avatarUrl,
      },
    });

    // Create identity records for external OAuth providers
    for (const ext of data.external_accounts) {
      const provider = this.mapProvider(ext.provider);
      if (!provider) continue;

      await this.prisma.identity.upsert({
        where: {
          provider_providerSub: {
            provider,
            providerSub: ext.provider_user_id,
          },
        },
        create: {
          id: generateId(),
          userId: user.id,
          provider,
          providerSub: ext.provider_user_id,
          email: ext.email_address ?? null,
        },
        update: { email: ext.email_address ?? null },
      });
    }

    // Emit domain event
    await this.eventDispatcher.emit(
      createDomainEvent('user.created', 'user', user.id, null, {
        clerkId,
        email,
        firstName,
        lastName,
      }),
    );

    this.logger.log(`User created/synced: ${user.id} (clerkId: ${clerkId})`);
  }

  private async handleUserUpdated(rawData: unknown) {
    const data = clerkWebhookUserDataSchema.parse(rawData);
    const clerkId = data.id;
    const email = data.email_addresses[0]?.email_address ?? null;

    const result = await this.prisma.user.updateMany({
      where: { clerkId },
      data: {
        primaryEmail: email,
        firstName: data.first_name ?? null,
        lastName: data.last_name ?? null,
        avatarUrl: data.image_url ?? null,
      },
    });

    this.logger.log(`User updated: clerkId=${clerkId}, matched=${result.count}`);
  }

  private async handleUserDeleted(rawData: unknown) {
    const data = rawData as { id?: string };
    if (!data.id) {
      this.logger.warn('user.deleted event missing id');
      return;
    }

    const result = await this.prisma.user.updateMany({
      where: { clerkId: data.id },
      data: {
        accountStatus: 'pending_deletion',
        deletedAt: new Date(),
      },
    });

    this.logger.log(`User marked for deletion: clerkId=${data.id}, matched=${result.count}`);
  }

  /** Map Clerk provider names to our IdentityProvider enum */
  private mapProvider(clerkProvider: string): IdentityProvider | null {
    const mapping: Record<string, IdentityProvider> = {
      oauth_google: 'google',
      google: 'google',
      oauth_apple: 'apple',
      apple: 'apple',
    };
    return mapping[clerkProvider] ?? null;
  }
}
