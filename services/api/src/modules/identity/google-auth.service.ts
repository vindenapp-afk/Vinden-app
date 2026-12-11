import {
  Injectable,
  Logger,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import type { User } from '@prisma/client';
import { PrismaService } from '../../infra/db/prisma.service';
import { HatchConfigService } from '../../infra/config/config.service';
import { AuthTokenService, googleAudiences, verifyGoogleIdToken } from '../../infra/auth';
import { generateId } from '../../infra/db/id.helper';
import { IdentityService } from './identity.service';
import { DelayedJobHelper } from '../../infra/queue/delayed-job.helper';
import { cancelPendingDeletion } from '../../domain/account/deletion';

const SIGN_IN_STATUSES = new Set(['active', 'pending_onboarding']);

/**
 * Google Sign-In. Web (Google Identity Services) and mobile obtain a Google
 * **ID token** and post it here; we verify it against Google's JWKS (Web
 * Crypto, no SDK — see infra/auth/google-verify.util) for any of the configured
 * client ids, and mint the SAME local JWT every other login issues.
 *
 * The Google account is recorded in `identities` (provider google, the
 * token's `sub`). Resolution order:
 *   1. a google identity for this `sub`          → that user
 *   2. a user created by Google before identities were recorded
 *      (`clerk_id = google_<sub>`)               → that user (identity added)
 *   3. an account whose email is VERIFIED and equals the Google email
 *      (e.g. an email/password signup)          → link: same user, new identity
 *   4. otherwise                                 → new user + identity
 * Step 3 never links to an unverified email (pending sign-ups), so nobody can
 * pre-register someone else's address and wait for them to use Google.
 * The session token's subject stays the user's own auth subject, so linked
 * accounts keep their sessions and the guard needs no change.
 */
@Injectable()
export class GoogleAuthService {
  private readonly logger = new Logger(GoogleAuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: HatchConfigService,
    private readonly authTokenService: AuthTokenService,
    private readonly identityService: IdentityService,
    private readonly delayedJobs: DelayedJobHelper,
  ) {}

  async login(body: { idToken: string }) {
    const audiences = googleAudiences(this.config.get('GOOGLE_CLIENT_ID'));
    if (audiences.length === 0) {
      throw new ServiceUnavailableException('Google sign-in is not configured');
    }

    const claims = await verifyGoogleIdToken(body.idToken, audiences).catch(() => null);
    if (!claims) {
      throw new UnauthorizedException('Invalid Google token');
    }
    if (!claims.emailVerified) {
      throw new UnauthorizedException('Your Google email is not verified');
    }

    const email = claims.email.trim().toLowerCase();
    const { user, how } = await this.resolveUser(claims.sub, email, claims.name, claims.picture);
    // Signing in during the 30-day grace period cancels the scheduled deletion.
    if (
      user.accountStatus === 'pending_deletion' &&
      (await cancelPendingDeletion(this.prisma, this.delayedJobs, user.id))
    ) {
      user.accountStatus = 'active';
    }
    if (!SIGN_IN_STATUSES.has(user.accountStatus)) {
      throw new UnauthorizedException('Account is unavailable');
    }

    const token = await this.authTokenService.issue({
      sub: user.authSubject,
      uid: user.id,
      email: user.primaryEmail ?? email,
    });
    const routing = await this.identityService.getRoutingDecision(user.id);

    this.logger.log(`Google sign-in (${how}): user ${user.id}`);
    return { token, ...routing };
  }

  private async resolveUser(
    sub: string,
    email: string,
    name: string | undefined,
    picture: string | undefined,
  ): Promise<{ user: User; how: 'identity' | 'legacy' | 'linked' | 'created' }> {
    const identity = await this.prisma.identity.findUnique({
      where: { provider_providerSub: { provider: 'google', providerSub: sub } },
      include: { user: true },
    });
    if (identity) {
      const user = await this.refreshProfile(identity.user, email, picture);
      return { user, how: 'identity' };
    }

    const legacy = await this.prisma.user.findUnique({ where: { authSubject: `google_${sub}` } });
    if (legacy) {
      await this.recordIdentity(legacy.id, sub, email);
      return { user: await this.refreshProfile(legacy, email, picture), how: 'legacy' };
    }

    // Not filtered by status on purpose: a suspended or deactivated owner of
    // this address must block the sign-in (login() rejects it), not be skipped
    // so that Google quietly creates a second, unrestricted account. An account
    // in its deletion grace period has `deletedAt` set but is still the owner:
    // it is matched too, and login() cancels the deletion. A purged account has
    // no email left, so it never matches.
    const verifiedOwner = await this.prisma.user.findFirst({
      where: {
        primaryEmail: email,
        emailVerifiedAt: { not: null },
        OR: [{ deletedAt: null }, { accountStatus: 'pending_deletion' }],
      },
      orderBy: { createdAt: 'asc' },
    });
    if (verifiedOwner) {
      if (!SIGN_IN_STATUSES.has(verifiedOwner.accountStatus))
        return { user: verifiedOwner, how: 'linked' };
      await this.recordIdentity(verifiedOwner.id, sub, email);
      return { user: verifiedOwner, how: 'linked' };
    }

    const [firstName, ...rest] = (name ?? '').trim().split(/\s+/);
    const created = await this.prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          id: generateId(),
          authSubject: `google_${sub}`,
          primaryEmail: email,
          // Google vouched for the address (email_verified was checked above).
          emailVerifiedAt: new Date(),
          firstName: firstName || null,
          lastName: rest.length ? rest.join(' ') : null,
          avatarUrl: picture ?? null,
          accountStatus: 'active',
          // New Google users still go through onboarding (username, role, …);
          // getRoutingDecision returns route:'onboarding' until they finish.
          isOnboardingComplete: false,
          onboardingStep: 0,
        },
      });
      await tx.identity.create({
        data: { id: generateId(), userId: user.id, provider: 'google', providerSub: sub, email },
      });
      return user;
    });
    return { user: created, how: 'created' };
  }

  private recordIdentity(userId: string, sub: string, email: string) {
    return this.prisma.identity.upsert({
      where: { provider_providerSub: { provider: 'google', providerSub: sub } },
      create: { id: generateId(), userId, provider: 'google', providerSub: sub, email },
      update: { email },
    });
  }

  /** Google-created accounts follow their Google email and picture; linked ones keep their own. */
  private async refreshProfile(
    user: User,
    email: string,
    picture: string | undefined,
  ): Promise<User> {
    if (!user.authSubject.startsWith('google_')) return user;
    return this.prisma.user.update({
      where: { id: user.id },
      data: { primaryEmail: email, ...(picture ? { avatarUrl: picture } : {}) },
    });
  }
}
