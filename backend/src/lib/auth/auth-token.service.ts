import { Injectable } from '@nestjs/common';
import { HatchConfigService } from '../config/config.service';
import { PrismaService } from '../db/prisma.service';
import { generateId } from '../db/id.helper';
import { signJwt, verifyJwt } from './token.util';

/** 30 days. Every issued JWT has a matching durable server-side session. */
const TOKEN_TTL_SECONDS = 30 * 24 * 60 * 60;

export interface LocalTokenClaims {
  /** the user's `clerk_id` — matches how the guard + gateway resolve users */
  sub: string;
  /** internal user UUID */
  uid: string;
  email?: string;
}

export interface VerifiedLocalTokenClaims extends LocalTokenClaims {
  sessionId: string;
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

  async issue(claims: LocalTokenClaims): Promise<string> {
    const sessionId = generateId();
    const token = await signJwt(
      { sub: claims.sub, uid: claims.uid, email: claims.email, jti: sessionId },
      this.secret,
      TOKEN_TTL_SECONDS,
    );
    await this.prisma.userSession.create({
      data: {
        id: sessionId,
        userId: claims.uid,
        expiresAt: new Date(Date.now() + TOKEN_TTL_SECONDS * 1000),
      },
    });
    return token;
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
    return { sub: payload.sub, uid: payload.uid, email: payload.email, sessionId: payload.jti };
  }
}
