import {
  Injectable,
  Logger,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { PrismaService } from '../../lib/db/prisma.service';
import { HatchConfigService } from '../../lib/config/config.service';
import { AuthTokenService, verifyGoogleIdToken } from '../../lib/auth';
import { generateId } from '../../lib/db/id.helper';
import { IdentityService } from './identity.service';

/**
 * Google Sign-In. The frontend obtains a Google **ID token** (via Google
 * Identity Services) and posts it here; we verify it against Google's JWKS
 * (Web Crypto, no SDK — see lib/auth/google-verify.util) and mint the SAME
 * local JWT `LocalAuthService` issues, so every downstream consumer is
 * unchanged.
 *
 * The user row is keyed on `clerk_id = google_<sub>` — same "use the existing
 * column" trick as the local admin, so no migration.
 */
@Injectable()
export class GoogleAuthService {
  private readonly logger = new Logger(GoogleAuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: HatchConfigService,
    private readonly authTokenService: AuthTokenService,
    private readonly identityService: IdentityService,
  ) {}

  async login(body: { idToken: string }) {
    const clientId = this.config.get('GOOGLE_CLIENT_ID');
    if (!clientId) {
      throw new ServiceUnavailableException('Google sign-in is not configured');
    }

    const claims = await verifyGoogleIdToken(body.idToken, clientId).catch(() => null);
    if (!claims) {
      throw new UnauthorizedException('Invalid Google token');
    }
    if (!claims.emailVerified) {
      throw new UnauthorizedException('Your Google email is not verified');
    }

    const authSubject = `google_${claims.sub}`;
    const existing = await this.prisma.user.findUnique({ where: { authSubject } });
    if (existing && !['active', 'pending_onboarding'].includes(existing.accountStatus)) {
      throw new UnauthorizedException('Account is unavailable');
    }
    const email = claims.email.trim().toLowerCase();
    const [firstName, ...rest] = (claims.name ?? '').trim().split(/\s+/);

    const user = await this.prisma.user.upsert({
      where: { authSubject },
      create: {
        id: generateId(),
        authSubject,
        primaryEmail: email,
        firstName: firstName || null,
        lastName: rest.length ? rest.join(' ') : null,
        avatarUrl: claims.picture ?? null,
        accountStatus: 'active',
        // New Google users still go through onboarding (username, role, …);
        // getRoutingDecision returns route:'onboarding' until they finish.
        isOnboardingComplete: false,
        onboardingStep: 0,
      },
      // Refresh the mutable profile bits on every sign-in.
      update: {
        primaryEmail: email,
        ...(claims.picture ? { avatarUrl: claims.picture } : {}),
      },
    });
    if (!['active', 'pending_onboarding'].includes(user.accountStatus)) {
      throw new UnauthorizedException('Account is unavailable');
    }

    const token = await this.authTokenService.issue({
      sub: user.authSubject,
      uid: user.id,
      email: user.primaryEmail ?? email,
    });
    const routing = await this.identityService.getRoutingDecision(user.id);

    this.logger.log(`Google sign-in: ${email}`);
    return { token, ...routing };
  }
}
