import { Injectable } from '@nestjs/common';
import { HatchConfigService } from '../config/config.service';
import { signJwt, verifyJwt } from './token.util';

/** 30 days. Stateless — no server-side session store, no refresh token (yet). */
const TOKEN_TTL_SECONDS = 30 * 24 * 60 * 60;

export interface LocalTokenClaims {
  /** the user's `clerk_id` — matches how the guard + gateway resolve users */
  sub: string;
  /** internal user UUID */
  uid: string;
  email?: string;
}

/**
 * Issues and verifies the app's own session tokens (email/password admin now,
 * Google sign-in later — both mint the same token). Keyed off `JWT_SECRET`.
 */
@Injectable()
export class AuthTokenService {
  constructor(private readonly config: HatchConfigService) {}

  private get secret(): string {
    return this.config.get('JWT_SECRET');
  }

  issue(claims: LocalTokenClaims): Promise<string> {
    return signJwt(
      { sub: claims.sub, uid: claims.uid, email: claims.email },
      this.secret,
      TOKEN_TTL_SECONDS,
    );
  }

  async verify(token: string): Promise<LocalTokenClaims | null> {
    const payload = await verifyJwt(token, this.secret);
    if (!payload) return null;
    return { sub: payload.sub, uid: payload.uid, email: payload.email };
  }
}
