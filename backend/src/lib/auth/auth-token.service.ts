import { Injectable } from '@nestjs/common';
import { HatchConfigService } from '../config/config.service';
import { PrismaService } from '../db/prisma.service';
import { generateId } from '../db/id.helper';
import { signJwt, verifyJwt } from './token.util';

/** Renew when less than this fraction of the lifetime remains. */
const RENEW_BELOW_FRACTION = 0.25;

export interface LocalTokenClaims {
  /** the user's `clerk_id` — matches how the guard + gateway resolve users */
  sub: string;
  /** internal user UUID */
  uid: string;
  email?: string;
}

export interface VerifiedLocalTokenClaims extends LocalTokenClaims {
  sessionId: string;
  /** Server-side expiry of the session this token belongs to. */
  expiresAt: Date;
}

/**
 * Issues and verifies the app's own session tokens (email/password admin now,
 * Google sign-in later — both mint the same token). Keyed off `JWT_SECRET`.
 */
@Injectable()
export class AuthTokenService {
  constructor(
    private readonly config: HatchConfigService,
    private readonly prisma: PrismaService,
  ) {}

  private get secret(): string {
    return this.config.get('JWT_SECRET');
  }

  /** Session lifetime (SESSION_TTL_DAYS) in seconds. */
  private get ttlSeconds(): number {
    return this.config.get('SESSION_TTL_DAYS') * 24 * 60 * 60;
  }

  async issue(claims: LocalTokenClaims): Promise<string> {
    const sessionId = generateId();
    const token = await signJwt(
      { sub: claims.sub, uid: claims.uid, email: claims.email, jti: sessionId },
      this.secret,
      this.ttlSeconds,
    );
    await this.prisma.userSession.create({
      data: {
        id: sessionId,
        userId: claims.uid,
        expiresAt: new Date(Date.now() + this.ttlSeconds * 1000),
      },
    });
    return token;
  }

  /**
   * Sliding renewal. When the session has under a quarter of its lifetime left,
   * extend the server-side session and mint a fresh JWT for the SAME session id
   * (so revocation, the session list and socket eviction keep working). Returns
   * null when no renewal is due or the session was revoked/extended meanwhile.
   *
   * Only call this where the caller can hand the new token back to the client
   * (an HTTP response): extending the server session without delivering the new
   * JWT would change nothing, because the old JWT carries its own `exp`.
   */
  async renewIfDue(claims: VerifiedLocalTokenClaims): Promise<string | null> {
    const ttlMs = this.ttlSeconds * 1000;
    const now = Date.now();
    if (claims.expiresAt.getTime() - now >= ttlMs * RENEW_BELOW_FRACTION) return null;

    const newExpiry = new Date(now + ttlMs);
    // Guarded: never resurrect a revoked session, and let only one of several
    // concurrent requests perform the extension. The condition is "still due
    // for renewal", not "expires before my new expiry": a second request a
    // millisecond later has a later newExpiry and would renew again, whereas
    // after the first renewal the session is no longer due. (Never shortens:
    // newExpiry is always past the due threshold.)
    const dueBefore = new Date(now + ttlMs * RENEW_BELOW_FRACTION);
    const updated = await this.prisma.userSession.updateMany({
      where: { id: claims.sessionId, revokedAt: null, expiresAt: { lt: dueBefore } },
      data: { expiresAt: newExpiry },
    });
    if (updated.count !== 1) return null;

    return signJwt(
      { sub: claims.sub, uid: claims.uid, email: claims.email, jti: claims.sessionId },
      this.secret,
      this.ttlSeconds,
    );
  }

  async verify(token: string): Promise<VerifiedLocalTokenClaims | null> {
    const payload = await verifyJwt(token, this.secret);
    if (!payload?.jti) return null;
    const session = await this.prisma.userSession.findUnique({
      where: { id: payload.jti },
      select: { userId: true, expiresAt: true, revokedAt: true },
    });
    if (
      !session ||
      session.userId !== payload.uid ||
      session.revokedAt ||
      session.expiresAt <= new Date()
    ) {
      return null;
    }
    return {
      sub: payload.sub,
      uid: payload.uid,
      email: payload.email,
      sessionId: payload.jti,
      expiresAt: session.expiresAt,
    };
  }
}
