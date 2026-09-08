import { Injectable, Logger } from '@nestjs/common';
import { createClerkClient, verifyToken, type ClerkClient } from '@clerk/backend';
import { HatchConfigService } from '../config/config.service';
import { AuthTokenService } from '../auth';

/** Bearer-token prefix recognised only when LOAD_TEST_AUTH_BYPASS is on. */
export const LOAD_TEST_PREFIX = 'loadtest:';

export interface ClerkTokenPayload {
  /** Clerk user ID (e.g., "user_2abc...") */
  sub: string;
  /** Email from the Clerk token */
  email?: string;
  /** Clerk session ID */
  sessionId: string;
}

@Injectable()
export class ClerkService {
  private readonly logger = new Logger(ClerkService.name);
  private readonly clerk: ClerkClient;
  private readonly secretKey: string;
  private readonly jwtKey?: string;
  private readonly loadTestBypass: boolean;

  constructor(
    private config: HatchConfigService,
    private readonly authTokenService: AuthTokenService,
  ) {
    this.secretKey = config.get('CLERK_SECRET_KEY');
    this.jwtKey = config.get('CLERK_JWT_KEY') || undefined;
    this.loadTestBypass = config.get('LOAD_TEST_AUTH_BYPASS');

    if (this.loadTestBypass) {
      this.logger.warn(
        'LOAD_TEST_AUTH_BYPASS is ON — "Bearer loadtest:<clerk_id>" authenticates without Clerk. ' +
          'Never enable this on an internet-reachable deployment.',
      );
    }

    this.clerk = createClerkClient({
      secretKey: this.secretKey,
      publishableKey: config.get('CLERK_PUBLISHABLE_KEY'),
    });

    // Boot diagnostic: makes it obvious in the API console which verification
    // path is active. NETWORKLESS needs CLERK_JWT_KEY set; NETWORKED fetches the
    // JWKS from Clerk on each cold verify (and fails if egress is blocked).
    this.logger.log(
      this.jwtKey
        ? `Clerk token verification: NETWORKLESS (CLERK_JWT_KEY set, ${this.jwtKey.length} chars)`
        : 'Clerk token verification: NETWORKED (no CLERK_JWT_KEY — fetches JWKS per verify)',
    );
  }

  /**
   * Verify a Clerk session token (from Authorization: Bearer header).
   * Uses the Clerk secret key for verification, or optionally the PEM
   * public key (CLERK_JWT_KEY) for networkless verification.
   */
  async verifySessionToken(token: string): Promise<ClerkTokenPayload> {
    // Stage 10 (WS6.1) — load-test escape hatch. Placed here rather than in
    // ClerkAuthGuard so the REST guard and the WS gateway (which verifies the
    // handshake token itself) share one code path and one kill switch. Off by
    // default; a production boot with it on fails config validation.
    if (this.loadTestBypass && token.startsWith(LOAD_TEST_PREFIX)) {
      const clerkUserId = token.slice(LOAD_TEST_PREFIX.length);
      if (!clerkUserId) throw new Error('load-test token carries no clerk id');
      return { sub: clerkUserId, email: `${clerkUserId}@loadtest.local`, sessionId: 'loadtest' };
    }

    // Local session token (email/password admin now; Google sign-in later —
    // both mint the same token, see src/lib/auth). Shares this method so the
    // REST guard and the WS gateway need no changes; `sub` is the user's
    // clerk_id, which is what both resolve users by.
    const local = await this.authTokenService.verify(token);
    if (local) {
      return { sub: local.sub, email: local.email, sessionId: 'local' };
    }

    const verifyOptions: Parameters<typeof verifyToken>[1] = {
      secretKey: this.secretKey,
    };

    // If a PEM public key is provided, use it for networkless verification
    if (this.jwtKey) {
      verifyOptions.jwtKey = this.jwtKey;
    }

    const payload = await verifyToken(token, verifyOptions);

    return {
      sub: payload.sub,
      email: (payload as Record<string, unknown>).email as string | undefined,
      sessionId: (payload as Record<string, unknown>).sid as string,
    };
  }

  /** Fetch full Clerk user object (for webhook fallback or enrichment) */
  async getUser(clerkUserId: string) {
    return this.clerk.users.getUser(clerkUserId);
  }

  /** List active sessions for a user */
  async listUserSessions(clerkUserId: string) {
    return this.clerk.sessions.getSessionList({ userId: clerkUserId });
  }

  /** Revoke a specific session */
  async revokeSession(sessionId: string) {
    return this.clerk.sessions.revokeSession(sessionId);
  }

  /**
   * Stage 10 — delete the Clerk user as part of the 30-day account purge.
   * Idempotent: a 404 from Clerk means the user is already gone (e.g. a purge
   * retry after a partial failure), which is success for our purposes.
   */
  async deleteUser(clerkUserId: string): Promise<void> {
    try {
      await this.clerk.users.deleteUser(clerkUserId);
    } catch (err) {
      const status = (err as { status?: number }).status;
      if (status === 404) {
        this.logger.warn(`Clerk user ${clerkUserId} already deleted — continuing purge`);
        return;
      }
      throw err;
    }
  }
}
