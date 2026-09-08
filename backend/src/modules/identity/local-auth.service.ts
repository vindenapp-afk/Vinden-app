import {
  Injectable,
  Logger,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { PrismaService } from '../../lib/db/prisma.service';
import { HatchConfigService } from '../../lib/config/config.service';
import { AuthTokenService, verifyPassword } from '../../lib/auth';
import { generateId } from '../../lib/db/id.helper';
import { IdentityService } from './identity.service';

/**
 * The single local admin's synthetic `clerk_id`. Using the `clerk_id` column
 * (rather than a new column) means the auth guard and the realtime gateway,
 * which both resolve users by `clerk_id`, need no changes and no migration.
 */
const ADMIN_CLERK_ID = 'local_admin';

/**
 * Email/password login for the bootstrap admin. Credentials come from
 * ADMIN_EMAIL + ADMIN_PASSWORD_HASH (generate the hash with
 * `ts-node scripts/hash-password.ts`). Google sign-in (Phase 2) will add a
 * sibling method that mints the same token via AuthTokenService.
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
    const adminEmail = this.config.get('ADMIN_EMAIL');
    const adminHash = this.config.get('ADMIN_PASSWORD_HASH');
    if (!adminEmail || !adminHash) {
      throw new ServiceUnavailableException('Local auth is not configured');
    }

    const email = body.email.trim().toLowerCase();
    const ok =
      email === adminEmail.trim().toLowerCase() &&
      (await verifyPassword(body.password, adminHash));
    if (!ok) {
      throw new UnauthorizedException('Invalid email or password');
    }

    const user = await this.prisma.user.upsert({
      where: { clerkId: ADMIN_CLERK_ID },
      create: {
        id: generateId(),
        clerkId: ADMIN_CLERK_ID,
        primaryEmail: email,
        username: 'admin',
        firstName: 'Admin',
        accountStatus: 'active',
        isOnboardingComplete: true,
        onboardingStep: 5,
      },
      update: {},
    });

    const token = await this.authTokenService.issue({
      sub: user.clerkId,
      uid: user.id,
      email: user.primaryEmail ?? email,
    });
    const routing = await this.identityService.getRoutingDecision(user.id);

    this.logger.log(`Local admin login: ${email}`);
    return { token, ...routing };
  }
}
