import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { PrismaService } from '../../infra/db/prisma.service';
import { HatchConfigService } from '../../infra/config/config.service';
import { AuthTokenService, hashPassword, verifyPassword } from '../../infra/auth';
import { MailerService } from '../../infra/mail';
import { generateId } from '../../infra/db/id.helper';
import { IdentityService } from './identity.service';

const OTP_TTL_MS = 10 * 60_000;
const RESEND_COOLDOWN_MS = 30_000;

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

function emailSubject(email: string): string {
  return `email_${email}`;
}

function generateOtp(): string {
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  return String(100_000 + (buf[0] % 900_000));
}

/**
 * Email/password signup with OTP email verification — the "Create Account"
 * path LocalAuthService never had (that service is a single hardcoded
 * bootstrap admin). A User row is created eagerly at `pending_verification`
 * holding a password hash and a hashed OTP; verifyOtp is what actually mints
 * a session, so nothing is usable until the email is confirmed.
 */
@Injectable()
export class EmailAuthService {
  private readonly logger = new Logger(EmailAuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: HatchConfigService,
    private readonly authTokenService: AuthTokenService,
    private readonly identityService: IdentityService,
    private readonly mailer: MailerService,
  ) {}

  async register(body: { email: string; password: string }): Promise<{ email: string }> {
    const email = normalizeEmail(body.email);
    const adminEmail = this.config.get('ADMIN_EMAIL');
    if (adminEmail && email === adminEmail.trim().toLowerCase()) {
      throw new ConflictException('An account with this email already exists.');
    }

    const authSubject = emailSubject(email);
    const existing = await this.prisma.user.findUnique({ where: { authSubject } });
    if (existing && existing.accountStatus !== 'pending_verification') {
      throw new ConflictException('An account with this email already exists.');
    }
    // A verified account that owns this address through another login (e.g.
    // Google) gets the same answer: a second account for one address would
    // split the person's data. They sign in with that provider instead. An
    // account in its deletion grace period still owns the address (signing in
    // cancels the deletion); a purged account has no email left.
    const otherOwner = await this.prisma.user.findFirst({
      where: {
        primaryEmail: email,
        emailVerifiedAt: { not: null },
        OR: [{ deletedAt: null }, { accountStatus: 'pending_deletion' }],
        NOT: { authSubject },
      },
      select: { id: true },
    });
    if (otherOwner) {
      throw new ConflictException('An account with this email already exists.');
    }

    const passwordHash = await hashPassword(body.password);
    const code = generateOtp();
    const otpCodeHash = await hashPassword(code);
    const now = new Date();

    const pending = await this.prisma.user.upsert({
      where: { authSubject },
      create: {
        id: generateId(),
        authSubject,
        primaryEmail: email,
        accountStatus: 'pending_verification',
        isOnboardingComplete: false,
        onboardingStep: 0,
        passwordHash,
        otpCodeHash,
        otpExpiresAt: new Date(now.getTime() + OTP_TTL_MS),
        otpSentAt: now,
      },
      update: {
        passwordHash,
        otpCodeHash,
        otpExpiresAt: new Date(now.getTime() + OTP_TTL_MS),
        otpSentAt: now,
      },
    });

    await this.mailer.sendOtpEmail(email, code);
    this.logger.log(`Signup OTP sent: user ${pending.id}`);
    return { email };
  }

  async verifyOtp(body: { email: string; code: string }) {
    const email = normalizeEmail(body.email);
    const user = await this.prisma.user.findUnique({ where: { authSubject: emailSubject(email) } });

    if (!user || user.accountStatus !== 'pending_verification' || !this.hasValidOtp(user)) {
      throw new UnauthorizedException('Invalid OTP, please re-enter the OTP.');
    }
    if (!(await verifyPassword(body.code, user.otpCodeHash!))) {
      throw new UnauthorizedException('Invalid OTP, please re-enter the OTP.');
    }

    const verified = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.user.update({
        where: { id: user.id },
        data: {
          accountStatus: 'pending_onboarding',
          emailVerifiedAt: new Date(),
          otpCodeHash: null,
          otpExpiresAt: null,
          otpSentAt: null,
        },
      });
      // The verified address is this account's email login identity.
      await tx.identity.upsert({
        where: { provider_providerSub: { provider: 'email', providerSub: email } },
        create: {
          id: generateId(),
          userId: updated.id,
          provider: 'email',
          providerSub: email,
          email,
        },
        update: { userId: updated.id },
      });
      return updated;
    });

    const token = await this.authTokenService.issue({
      sub: verified.authSubject,
      uid: verified.id,
      email: verified.primaryEmail ?? email,
    });
    const routing = await this.identityService.getRoutingDecision(verified.id);

    this.logger.log(`Signup verified: user ${verified.id}`);
    return { token, ...routing };
  }

  /**
   * Resend for BOTH signup verification and password reset — whichever OTP
   * flow the user currently has in progress (gated on otpCodeHash being
   * set, not on accountStatus, so it covers both).
   */
  async resendOtp(body: { email: string }): Promise<{ sentAt: string }> {
    const email = normalizeEmail(body.email);
    const user = await this.prisma.user.findUnique({ where: { authSubject: emailSubject(email) } });
    if (!user || !user.otpCodeHash) {
      throw new NotFoundException('No verification in progress for this email.');
    }
    this.checkResendCooldown(user.otpSentAt);

    const now = await this.issueOtp(user.id, email);
    this.logger.log(`OTP resent: user ${user.id}`);
    return { sentAt: now.toISOString() };
  }

  /**
   * Starts a password reset for an existing, already-verified email/password
   * account — reuses the same otp* columns signup uses (they're always
   * clear by the time an account is real, so there's no collision).
   */
  async forgotPassword(body: { email: string }): Promise<{ email: string }> {
    const email = normalizeEmail(body.email);
    const user = await this.prisma.user.findUnique({ where: { authSubject: emailSubject(email) } });
    // Same answer whether or not the account exists, so this endpoint cannot be
    // used to find out who has an account. Only a real account gets a code.
    if (!user || !user.passwordHash || user.accountStatus === 'pending_verification') {
      return { email };
    }
    this.checkResendCooldown(user.otpSentAt);

    await this.issueOtp(user.id, email);
    this.logger.log(`Password-reset OTP sent: user ${user.id}`);
    return { email };
  }

  /**
   * Verifies the reset OTP and sets the new password in one call — there's
   * no separate "verify" step server-side (see the mobile ResetPasswordScreen
   * comment for why): the code and the new password are checked together,
   * so nothing is ever "verified but not yet consumed."
   */
  async resetPassword(body: {
    email: string;
    code: string;
    newPassword: string;
  }): Promise<{ ok: true }> {
    const email = normalizeEmail(body.email);
    const user = await this.prisma.user.findUnique({ where: { authSubject: emailSubject(email) } });

    if (
      !user ||
      !user.passwordHash ||
      user.accountStatus === 'pending_verification' ||
      !this.hasValidOtp(user)
    ) {
      throw new UnauthorizedException('Invalid OTP, please re-enter the OTP.');
    }
    if (!(await verifyPassword(body.code, user.otpCodeHash!))) {
      throw new UnauthorizedException('Invalid OTP, please re-enter the OTP.');
    }

    const passwordHash = await hashPassword(body.newPassword);
    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: user.id },
        data: {
          passwordHash,
          otpCodeHash: null,
          otpExpiresAt: null,
          otpSentAt: null,
        },
      }),
      this.prisma.userSession.updateMany({
        where: { userId: user.id, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
    ]);

    this.logger.log(`Password reset: user ${user.id}`);
    return { ok: true };
  }

  private hasValidOtp(user: { otpCodeHash: string | null; otpExpiresAt: Date | null }): boolean {
    return !!user.otpCodeHash && !!user.otpExpiresAt && user.otpExpiresAt.getTime() >= Date.now();
  }

  private checkResendCooldown(otpSentAt: Date | null): void {
    if (!otpSentAt) return;
    const elapsedMs = Date.now() - otpSentAt.getTime();
    if (elapsedMs < RESEND_COOLDOWN_MS) {
      const waitSeconds = Math.ceil((RESEND_COOLDOWN_MS - elapsedMs) / 1000);
      throw new BadRequestException(`Please wait ${waitSeconds}s before requesting another code.`);
    }
  }

  private async issueOtp(userId: string, email: string): Promise<Date> {
    const code = generateOtp();
    const otpCodeHash = await hashPassword(code);
    const now = new Date();
    await this.prisma.user.update({
      where: { id: userId },
      data: { otpCodeHash, otpExpiresAt: new Date(now.getTime() + OTP_TTL_MS), otpSentAt: now },
    });
    await this.mailer.sendOtpEmail(email, code);
    return now;
  }
}
