import { Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { PrismaService } from '../../infra/db/prisma.service';
import { HatchConfigService } from '../../infra/config/config.service';
import { AuthTokenService, verifyPassword } from '../../infra/auth';
import { generateId } from '../../infra/db/id.helper';
import { IdentityService } from './identity.service';

/**
 * The single local admin's synthetic `clerk_id`. Using the `clerk_id` column
 * (rather than a new column) means the auth guard and the realtime gateway,
 * which both resolve users by `clerk_id`, need no changes and no migration.
 */
const ADMIN_CLERK_ID = 'local_admin';

/**
 * Email/password login. Two paths:
 * 1. The bootstrap admin — credentials come from ADMIN_EMAIL +
 *    ADMIN_PASSWORD_HASH (generate the hash with `ts-node scripts/hash-password.ts`).
 * 2. Anyone who signed up via EmailAuthService.register — keyed on the same
 *    `clerk_id = email_<email>` convention, checked against their own
 *    `passwordHash`. Must have finished OTP verification (accountStatus is
 *    never `pending_verification` for a real login).
 */
@Injectable()
export class LocalAuthService {
  private readonly logger = new Logger(LocalAuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: HatchConfigService,
    private readonly authTokenService: AuthTokenService,
    private readonly identityService: IdentityService,
  ) {}

  async login(body: { email: string; password: string }) {
    const email = body.email.trim().toLowerCase();

    const user =
      (await this.tryAdminLogin(email, body.password)) ??
      (await this.tryEmailLogin(email, body.password));
    if (!user) {
      throw new UnauthorizedException('Invalid email or password');
    }
    if (user.accountStatus === 'suspended' || user.accountStatus === 'pending_deletion') {
      throw new UnauthorizedException('Account is unavailable');
    }

    const token = await this.authTokenService.issue({
      sub: user.authSubject,
      uid: user.id,
      email: user.primaryEmail ?? email,
    });
    const routing = await this.identityService.getRoutingDecision(user.id);

    this.logger.log(`Local login: user ${user.id}`);
    return { token, ...routing };
  }

  private async tryAdminLogin(email: string, password: string) {
    const adminEmail = this.config.get('ADMIN_EMAIL');
    const adminHash = this.config.get('ADMIN_PASSWORD_HASH');
    if (!adminEmail || !adminHash) return null;
    if (email !== adminEmail.trim().toLowerCase()) return null;
    if (!(await verifyPassword(password, adminHash))) return null;

    return this.prisma.user.upsert({
      where: { authSubject: ADMIN_CLERK_ID },
      create: {
        id: generateId(),
        authSubject: ADMIN_CLERK_ID,
        primaryEmail: email,
        username: 'admin',
        firstName: 'Admin',
        accountStatus: 'active',
        isOnboardingComplete: true,
        onboardingStep: 5,
      },
      update: {},
    });
  }

  private async tryEmailLogin(email: string, password: string) {
    const user = await this.prisma.user.findUnique({ where: { authSubject: `email_${email}` } });
    if (
      !user ||
      !user.passwordHash ||
      !['active', 'pending_onboarding'].includes(user.accountStatus)
    )
      return null;
    if (!(await verifyPassword(password, user.passwordHash))) return null;
    return user;
  }
}
