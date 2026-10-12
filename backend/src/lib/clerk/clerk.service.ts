import { Injectable, Logger } from '@nestjs/common';
import { HatchConfigService } from '../config/config.service';
import { AuthTokenService } from '../auth';

/**
 * Session-token verification for the HTTP guard and the realtime gateway.
 *
 * Historically this wrapped Clerk; Clerk was replaced by local JWT auth
 * (ADR 0008). The class + method names are kept so the guard, the gateway and
 * the integration-test mocks (`test/factories/token.factory.ts`) need no
 * changes. It now verifies:
 *   1. `loadtest:<user_id>` bearer tokens when LOAD_TEST_AUTH_BYPASS is on, and
 *   2. local JWTs minted by `src/lib/auth` (email/password admin now, Google
 *      sign-in later — both mint the same token).
 */
export const LOAD_TEST_PREFIX = 'loadtest:';

export interface ClerkTokenPayload {
  /** The user's `clerk_id` column value — what the guard/gateway resolve users by. */
  sub: string;
  /** Email from the verified token, when present. */
  email?: string;
  /** Opaque session id — `'loadtest'` or the durable local session UUID. */
  sessionId: string;
  /**
   * A fresh token for this session when it was due for sliding renewal. Only
   * populated when the caller passes `{ renew: true }` (the HTTP guard), because
   * only an HTTP response can hand the new token back to the client.
   */
  renewedToken?: string;
}

@Injectable()
export class ClerkService {
  private readonly logger = new Logger(ClerkService.name);
  private readonly loadTestBypass: boolean;

  constructor(
    config: HatchConfigService,
    private readonly authTokenService: AuthTokenService,
  ) {
    this.loadTestBypass = config.get('LOAD_TEST_AUTH_BYPASS');
    if (this.loadTestBypass) {
      this.logger.warn(
        'LOAD_TEST_AUTH_BYPASS is ON — "Bearer loadtest:<user_id>" authenticates without a real token. ' +
          'Never enable this on an internet-reachable deployment.',
      );
    }
  }

  /** Verify an `Authorization: Bearer` token (HTTP header or WS handshake). */
  async verifySessionToken(
    token: string,
    opts: { renew?: boolean } = {},
  ): Promise<ClerkTokenPayload> {
    // Load-test escape hatch — shared by the REST guard and the WS gateway so
    // there is one code path and one kill switch. A production boot with it on
    // fails config validation.
    if (this.loadTestBypass && token.startsWith(LOAD_TEST_PREFIX)) {
      const userId = token.slice(LOAD_TEST_PREFIX.length);
      if (!userId) throw new Error('load-test token carries no user id');
      return { sub: userId, email: `${userId}@loadtest.local`, sessionId: 'loadtest' };
    }

    const local = await this.authTokenService.verify(token);
    if (local) {
      let renewedToken: string | undefined;
      if (opts.renew) {
        // Best effort: a failed renewal must never fail the request it rode on.
        renewedToken =
          (await this.authTokenService.renewIfDue(local).catch(() => null)) ?? undefined;
      }
      return { sub: local.sub, email: local.email, sessionId: local.sessionId, renewedToken };
    }

    throw new Error('Token is not a valid local session token');
  }
}
