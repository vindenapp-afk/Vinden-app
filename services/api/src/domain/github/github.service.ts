import { HttpException, Inject, Injectable, Logger, Optional } from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import Redis from 'ioredis';
import { Prisma } from '@prisma/client';
import { HatchConfigService } from '../../infra/config/config.service';
import { PrismaService } from '../../infra/db/prisma.service';
import { CACHE_REDIS } from '../../infra/redis/redis.provider';
import {
  GithubApi,
  GithubAuthError,
  GithubCodeError,
  GithubRepo,
  GithubTokens,
} from './github-api';
import { decryptToken, encryptToken, parseTokenKey, TokenDecryptError } from './token-crypto';
import { githubErrors } from './github.errors';

export const GITHUB_API = Symbol('GITHUB_API');
const STATE_TTL_S = 600;
/** Refresh this long before GitHub's expiry so a token never dies mid-request. */
const EXPIRY_SKEW_MS = 60_000;
const REFRESH_LOCK_MS = 15_000;
const REFRESH_WAIT_STEPS = 20;
const REFRESH_WAIT_MS = 250;

export interface GithubStatus {
  configured: boolean;
  connected: boolean;
  status: 'active' | 'revoked' | null;
  login: string | null;
  connectedAt: Date | null;
  installUrl: string | null;
  /** One-time project submissions used / allowed (FREE_PROJECT_LIMIT). */
  projects: { used: number; limit: number };
}

/** A repository + commit resolved server-side for a one-time submission. */
export interface ResolvedSubmission {
  githubRepoId: string;
  repoFullName: string;
  repoUrl: string;
  branch: string;
  commitSha: string;
}

/**
 * GitHub App user authorization: connect (OAuth + PKCE + state bound to the
 * signed-in user), repository listing, token refresh, and disconnect.
 * Tokens never leave this service except as the return value of
 * getAccessToken() (for the verification pipeline); they are not logged.
 */
@Injectable()
export class GithubService {
  private readonly logger = new Logger(GithubService.name);
  private readonly key: Buffer | null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: HatchConfigService,
    @Inject(CACHE_REDIS) private readonly redis: Redis,
    @Optional() @Inject(GITHUB_API) private readonly injectedApi?: GithubApi | null,
  ) {
    const raw = this.config.get('GITHUB_TOKEN_ENC_KEY');
    this.key = raw ? parseTokenKey(raw) : null;
  }

  private get api(): GithubApi | null {
    if (this.injectedApi) return this.injectedApi;
    const clientId = this.config.get('GITHUB_APP_CLIENT_ID');
    const clientSecret = this.config.get('GITHUB_APP_CLIENT_SECRET');
    return clientId && clientSecret ? new GithubApi({ clientId, clientSecret }) : null;
  }

  private settings() {
    const api = this.api;
    const origin = this.config.get('GITHUB_APP_WEB_ORIGIN');
    const slug = this.config.get('GITHUB_APP_SLUG');
    if (!api || !origin || !slug || !this.key) throw githubErrors.notConfigured();
    return {
      api,
      key: this.key,
      redirectUri: `${new URL(origin).origin}/settings/github`,
      installUrl: `https://github.com/apps/${slug}/installations/new`,
    };
  }

  private configuredOrNull() {
    try {
      return this.settings();
    } catch {
      return null;
    }
  }

  async status(userId: string): Promise<GithubStatus> {
    const s = this.configuredOrNull();
    const [row, used] = await Promise.all([
      this.prisma.githubConnection.findUnique({
        where: { userId },
        select: { login: true, status: true, connectedAt: true },
      }),
      this.prisma.workSubmission.count({ where: { userId } }),
    ]);
    return {
      configured: s !== null,
      connected: row?.status === 'active',
      status: row?.status ?? null,
      login: row?.login ?? null,
      connectedAt: row?.connectedAt ?? null,
      installUrl: s?.installUrl ?? null,
      projects: { used, limit: this.config.get('FREE_PROJECT_LIMIT') },
    };
  }

  /**
   * Resolve a repository the user granted to the app (by id) and the commit
   * at the head of its default branch. The client never supplies the SHA.
   */
  async resolveSubmission(userId: string, githubRepoId: string): Promise<ResolvedSubmission> {
    const { api } = this.settings();
    const token = await this.getAccessToken(userId);
    try {
      const repo = await api.getRepo(token, githubRepoId);
      if (!repo) throw githubErrors.repoNotAccessible();
      const sha = await api.getBranchHeadSha(token, repo.fullName, repo.defaultBranch);
      if (!sha) throw githubErrors.repoEmpty();
      return {
        githubRepoId: repo.id,
        repoFullName: repo.fullName,
        repoUrl: repo.htmlUrl,
        branch: repo.defaultBranch,
        commitSha: sha,
      };
    } catch (e) {
      throw await this.handleApiError(userId, e, 'resolve');
    }
  }

  async start(userId: string): Promise<{ url: string; state: string }> {
    const { api, redirectUri } = this.settings();
    const state = randomBytes(32).toString('base64url');
    const verifier = randomBytes(32).toString('base64url');
    // The user id is part of the key: a callback completed by another signed-in
    // user (a forwarded link) cannot attach this authorization to them.
    await this.redis.set(this.stateKey(userId, state), verifier, 'EX', STATE_TTL_S);
    const codeChallenge = createHash('sha256').update(verifier).digest('base64url');
    return { url: api.authorizeUrl({ state, codeChallenge, redirectUri }), state };
  }

  async complete(userId: string, state: string, code: string): Promise<GithubStatus> {
    const verifier = await this.redis.getdel(this.stateKey(userId, state));
    if (!verifier) throw githubErrors.stateInvalid();
    const { api, key, redirectUri } = this.settings();

    let tokens: GithubTokens;
    let user: { id: string; login: string };
    try {
      tokens = await api.exchangeCode(code, verifier, redirectUri);
      user = await api.getUser(tokens.accessToken);
    } catch (e) {
      throw this.mapError(e, 'complete');
    }

    const owner = await this.prisma.githubConnection.findUnique({
      where: { githubUserId: user.id },
      select: { userId: true },
    });
    // Not revoking here: the grant is shared with the account that owns it.
    if (owner && owner.userId !== userId) throw githubErrors.accountInUse();

    const data = {
      githubUserId: user.id,
      login: user.login,
      status: 'active' as const,
      revokedAt: null,
      connectedAt: new Date(),
      ...this.encrypted(key, userId, tokens),
    };
    try {
      await this.prisma.githubConnection.upsert({
        where: { userId },
        create: { userId, ...data },
        update: data,
      });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        throw githubErrors.accountInUse();
      }
      throw e;
    }
    this.logger.log(`github connected user=${userId}`);
    return this.status(userId);
  }

  async disconnect(userId: string): Promise<{ disconnected: boolean; revokedAtGithub: boolean }> {
    const row = await this.prisma.githubConnection.findUnique({ where: { userId } });
    if (!row) return { disconnected: false, revokedAtGithub: false };
    let revokedAtGithub = row.status === 'revoked';
    const s = this.configuredOrNull();
    if (!revokedAtGithub && s && row.accessTokenEnc) {
      try {
        revokedAtGithub = await s.api.revokeGrant(decryptToken(s.key, userId, row.accessTokenEnc));
      } catch {
        revokedAtGithub = false;
      }
    }
    await this.prisma.githubConnection.deleteMany({ where: { userId } });
    this.logger.log(`github disconnected user=${userId} revokedAtGithub=${revokedAtGithub}`);
    return { disconnected: true, revokedAtGithub };
  }

  async listRepos(userId: string): Promise<{ items: GithubRepo[]; installUrl: string }> {
    const { api, installUrl } = this.settings();
    const token = await this.getAccessToken(userId);
    try {
      return { items: await api.listRepos(token), installUrl };
    } catch (e) {
      throw await this.handleApiError(userId, e, 'repos');
    }
  }

  /**
   * A usable access token for the user, refreshed if it is about to expire.
   * Throws github_not_connected / github_reconnect_required / github_unavailable.
   */
  async getAccessToken(userId: string): Promise<string> {
    const { key } = this.settings();
    const row = await this.prisma.githubConnection.findUnique({ where: { userId } });
    if (!row) throw githubErrors.notConnected();
    if (row.status !== 'active' || !row.accessTokenEnc) throw githubErrors.reconnect();
    if (this.fresh(row.accessTokenExpiresAt)) return this.decrypt(key, userId, row.accessTokenEnc);
    return this.refreshLocked(userId);
  }

  /** GitHub said the tokens are dead: keep the row (status shows "reconnect"), drop the tokens. */
  async markRevoked(userId: string): Promise<void> {
    await this.prisma.githubConnection.updateMany({
      where: { userId },
      data: {
        status: 'revoked',
        revokedAt: new Date(),
        accessTokenEnc: null,
        accessTokenExpiresAt: null,
        refreshTokenEnc: null,
        refreshTokenExpiresAt: null,
      },
    });
    this.logger.warn(`github tokens rejected, connection marked revoked user=${userId}`);
  }

  async handleApiError(userId: string, e: unknown, op: string): Promise<Error> {
    if (e instanceof GithubAuthError) {
      await this.markRevoked(userId);
      return githubErrors.reconnect();
    }
    return this.mapError(e, op);
  }

  private async refreshLocked(userId: string): Promise<string> {
    const { api, key } = this.settings();
    const lockKey = `github-refresh:${userId}`;
    const lock = randomBytes(8).toString('hex');
    const acquired = await this.redis.set(lockKey, lock, 'PX', REFRESH_LOCK_MS, 'NX');
    if (acquired !== 'OK') {
      // Another request is refreshing (refresh tokens are single use): wait for it.
      for (let i = 0; i < REFRESH_WAIT_STEPS; i++) {
        await new Promise((r) => setTimeout(r, REFRESH_WAIT_MS));
        const row = await this.prisma.githubConnection.findUnique({ where: { userId } });
        if (!row || row.status !== 'active' || !row.accessTokenEnc) throw githubErrors.reconnect();
        if (this.fresh(row.accessTokenExpiresAt))
          return this.decrypt(key, userId, row.accessTokenEnc);
      }
      throw githubErrors.unavailable();
    }
    try {
      const row = await this.prisma.githubConnection.findUnique({ where: { userId } });
      if (!row) throw githubErrors.notConnected();
      if (row.status !== 'active' || !row.accessTokenEnc) throw githubErrors.reconnect();
      if (this.fresh(row.accessTokenExpiresAt))
        return this.decrypt(key, userId, row.accessTokenEnc);
      if (
        !row.refreshTokenEnc ||
        (row.refreshTokenExpiresAt && row.refreshTokenExpiresAt.getTime() <= Date.now())
      ) {
        await this.markRevoked(userId);
        throw githubErrors.reconnect();
      }
      let tokens: GithubTokens;
      try {
        tokens = await api.refresh(this.decrypt(key, userId, row.refreshTokenEnc));
      } catch (e) {
        throw await this.handleApiError(userId, e, 'refresh');
      }
      await this.prisma.githubConnection.updateMany({
        where: { userId, refreshTokenEnc: row.refreshTokenEnc },
        data: this.encrypted(key, userId, tokens),
      });
      return tokens.accessToken;
    } finally {
      // Release only our own lock.
      if ((await this.redis.get(lockKey)) === lock) await this.redis.del(lockKey);
    }
  }

  private fresh(expiresAt: Date | null): boolean {
    return expiresAt === null || expiresAt.getTime() - EXPIRY_SKEW_MS > Date.now();
  }

  private decrypt(key: Buffer, userId: string, blob: string): string {
    try {
      return decryptToken(key, userId, blob);
    } catch (e) {
      if (e instanceof TokenDecryptError) {
        // Key rotated or row tampered with: the stored token is unusable.
        this.logger.error(`github token undecryptable user=${userId}`);
        throw githubErrors.reconnect();
      }
      throw e;
    }
  }

  private encrypted(key: Buffer, userId: string, t: GithubTokens) {
    return {
      accessTokenEnc: encryptToken(key, userId, t.accessToken),
      accessTokenExpiresAt: t.accessTokenExpiresAt,
      refreshTokenEnc: t.refreshToken ? encryptToken(key, userId, t.refreshToken) : null,
      refreshTokenExpiresAt: t.refreshTokenExpiresAt,
    };
  }

  private mapError(e: unknown, op: string): Error {
    if (e instanceof GithubCodeError) return githubErrors.codeInvalid();
    if (e instanceof GithubAuthError) return githubErrors.reconnect();
    if (e instanceof HttpException) return e; // already a client-facing error
    this.logger.warn(`github ${op} failed: ${e instanceof Error ? e.message : 'unknown'}`);
    return githubErrors.unavailable();
  }

  private stateKey(userId: string, state: string) {
    return `github-oauth:${userId}:${state}`;
  }
}
