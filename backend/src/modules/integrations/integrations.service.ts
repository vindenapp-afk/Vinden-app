import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import Redis from 'ioredis';
import { Prisma } from '@prisma/client';
import { HatchConfigService } from '../../lib/config/config.service';
import { PrismaService } from '../../lib/db/prisma.service';
import { CACHE_REDIS } from '../../lib/redis/redis.provider';

const providers = {
  github: {
    label: 'GitHub',
    auth: 'https://github.com/login/oauth/authorize',
    token: 'https://github.com/login/oauth/access_token',
    profile: 'https://api.github.com/user',
    scope: 'read:user',
    idKey: 'GITHUB_OAUTH_CLIENT_ID',
    secretKey: 'GITHUB_OAUTH_CLIENT_SECRET',
  },
  figma: {
    label: 'Figma',
    auth: 'https://www.figma.com/oauth',
    token: 'https://api.figma.com/v1/oauth/token',
    profile: 'https://api.figma.com/v1/me',
    scope: 'current_user:read',
    idKey: 'FIGMA_OAUTH_CLIENT_ID',
    secretKey: 'FIGMA_OAUTH_CLIENT_SECRET',
  },
  linkedin: {
    label: 'LinkedIn',
    auth: 'https://www.linkedin.com/oauth/v2/authorization',
    token: 'https://www.linkedin.com/oauth/v2/accessToken',
    profile: 'https://api.linkedin.com/v2/userinfo',
    scope: 'openid profile',
    idKey: 'LINKEDIN_OAUTH_CLIENT_ID',
    secretKey: 'LINKEDIN_OAUTH_CLIENT_SECRET',
  },
} as const;
export type Provider = keyof typeof providers;

@Injectable()
export class IntegrationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: HatchConfigService,
    @Inject(CACHE_REDIS) private readonly redis: Redis,
  ) {}
  private provider(name: string) {
    if (!Object.prototype.hasOwnProperty.call(providers, name))
      throw new BadRequestException('Unsupported integration.');
    return providers[name as Provider];
  }
  private settings(name: string) {
    const provider = this.provider(name);
    const clientId = this.config.get(provider.idKey);
    const clientSecret = this.config.get(provider.secretKey);
    const origin = this.config.get('INTEGRATIONS_WEB_ORIGIN');
    if (!clientId || !clientSecret || !origin)
      throw new ServiceUnavailableException('This integration is not configured yet.');
    const url = new URL(origin);
    if (
      url.protocol !== 'https:' ||
      url.username ||
      url.password ||
      url.pathname !== '/' ||
      url.search ||
      url.hash
    )
      throw new ServiceUnavailableException('Integration return origin is invalid.');
    return { provider, clientId, clientSecret, redirect: `${url.origin}/settings/integrations` };
  }
  async list(userId: string) {
    const links = await this.prisma.linkedProfile.findMany({
      where: { userId },
      select: { provider: true, displayName: true, connectedAt: true },
    });
    return {
      items: Object.entries(providers).map(([key, provider]) => {
        let configured = false;
        try {
          this.settings(key);
          configured = true;
        } catch {
          /* no credentials */
        }
        return {
          key,
          label: provider.label,
          configured,
          connection: links.find((link) => link.provider === key) ?? null,
        };
      }),
    };
  }
  async start(userId: string, name: string) {
    const { provider, clientId, redirect } = this.settings(name);
    const state = randomBytes(32).toString('base64url');
    const verifier = randomBytes(32).toString('base64url');
    await this.redis.set(
      `integration-oauth:${userId}:${state}`,
      JSON.stringify({ name, verifier }),
      'EX',
      600,
    );
    const url = new URL(provider.auth);
    url.search = new URLSearchParams({
      client_id: clientId,
      redirect_uri: redirect,
      scope: provider.scope,
      state,
      response_type: 'code',
    }).toString();
    if (name !== 'linkedin') {
      url.searchParams.set(
        'code_challenge',
        createHash('sha256').update(verifier).digest('base64url'),
      );
      url.searchParams.set('code_challenge_method', 'S256');
    }
    return { url: url.href, state };
  }
  async complete(userId: string, state: string, code: string) {
    // The authenticated user is part of the Redis key; another user's callback cannot link here.
    const saved = await this.redis.getdel(`integration-oauth:${userId}:${state}`);
    if (!saved)
      throw new BadRequestException(
        'This connection request expired or was already used. Please connect again.',
      );
    const { name, verifier } = JSON.parse(saved) as { name: string; verifier: string };
    const { provider, clientId, clientSecret, redirect } = this.settings(name);
    const body = new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      redirect_uri: redirect,
    });
    const headers: Record<string, string> = {
      'Content-Type': 'application/x-www-form-urlencoded',
      Accept: 'application/json',
    };
    if (name === 'figma')
      headers.Authorization = `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString('base64')}`;
    else {
      body.set('client_id', clientId);
      body.set('client_secret', clientSecret);
    }
    if (name !== 'linkedin') body.set('code_verifier', verifier);
    try {
      const response = await fetch(provider.token, {
        method: 'POST',
        headers,
        body,
        redirect: 'error',
        signal: AbortSignal.timeout(10000),
      });
      if (!response.ok) throw new Error('token');
      const token = (await response.json()) as { access_token?: string };
      if (!token.access_token) throw new Error('token');
      const profileResponse = await fetch(provider.profile, {
        headers: {
          Authorization: `Bearer ${token.access_token}`,
          Accept: 'application/json',
          'User-Agent': 'Vinden',
        },
        redirect: 'error',
        signal: AbortSignal.timeout(10000),
      });
      if (!profileResponse.ok) throw new Error('profile');
      const profile = (await profileResponse.json()) as Record<string, unknown>;
      const externalId = name === 'linkedin' ? profile.sub : profile.id;
      const displayName = profile.name || profile.handle || profile.login || externalId;
      if (
        (typeof externalId !== 'string' && typeof externalId !== 'number') ||
        !externalId ||
        typeof displayName !== 'string' ||
        !displayName.trim()
      )
        throw new Error('profile');
      // Keep verified identity only. Do not retain provider access/refresh tokens.
      await this.prisma.linkedProfile.upsert({
        where: { userId_provider: { userId, provider: name } },
        create: {
          userId,
          provider: name,
          externalId: String(externalId),
          displayName: displayName.slice(0, 200),
        },
        update: {
          externalId: String(externalId),
          displayName: displayName.slice(0, 200),
          connectedAt: new Date(),
        },
      });
      return { connected: true };
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002')
        throw new ConflictException(
          'This provider account is already linked to another Vinden account.',
        );
      throw new BadRequestException('Could not verify this account. Please connect again.');
    }
  }
  async disconnect(userId: string, name: string) {
    this.provider(name);
    await this.prisma.linkedProfile.deleteMany({ where: { userId, provider: name } });
    return { disconnected: true };
  }
}
