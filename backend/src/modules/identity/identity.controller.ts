import { Controller, Get, Delete, Param, Post, Body, HttpCode, HttpStatus } from '@nestjs/common';
import { IdentityService } from './identity.service';
import { LocalAuthService } from './local-auth.service';
import { GoogleAuthService } from './google-auth.service';
import { EmailAuthService } from './email-auth.service';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Principal } from '../../common/guards/auth.guard';
import { SkipOnboardingCheck } from '../../common/decorators/skip-onboarding.decorator';
import { Public } from '../../common/decorators/public.decorator';
import { RateLimit } from '../../common/decorators/rate-limit.decorator';
import { AllowPendingDeletion } from '../../common/decorators/allow-pending-deletion.decorator';
import {
  LoginDto,
  GoogleLoginDto,
  RegisterDto,
  VerifyOtpDto,
  ResendOtpDto,
  ForgotPasswordDto,
  ResetPasswordDto,
} from './schemas/auth.schema';

/**
 * Identity controller — auth info + session management.
 *
 * POST /auth/login   → email/password admin login (local JWT).
 * POST /auth/google  → Google Sign-In (verifies the Google ID token, mints the same local JWT).
 * GET  /auth/me      → routing decision, called after login.
 */
@Controller('auth')
export class IdentityController {
  constructor(
    private identityService: IdentityService,
    private localAuthService: LocalAuthService,
    private googleAuthService: GoogleAuthService,
    private emailAuthService: EmailAuthService,
  ) {}

  /**
   * POST /api/v1/auth/login
   *
   * Email/password login for the bootstrap admin. Public + onboarding-exempt
   * because the caller has no token yet. Returns `{ token, route, user }`.
   */
  @Public()
  @SkipOnboardingCheck()
  @Post('login')
  @RateLimit('auth')
  @HttpCode(HttpStatus.OK)
  async login(@Body() body: LoginDto) {
    return this.localAuthService.login(body);
  }

  /**
   * POST /api/v1/auth/google
   *
   * Google Sign-In: verifies the Google ID token against Google's JWKS and
   * mints the same local JWT as `/auth/login`. Public + onboarding-exempt.
   * Returns `{ token, route, user }`; a brand-new Google user gets
   * `route: 'onboarding'`.
   */
  @Public()
  @SkipOnboardingCheck()
  @Post('google')
  @RateLimit('auth')
  @HttpCode(HttpStatus.OK)
  async google(@Body() body: GoogleLoginDto) {
    return this.googleAuthService.login(body);
  }

  /**
   * POST /api/v1/auth/register
   *
   * Starts email/password signup: creates a `pending_verification` user and
   * emails a 6-digit OTP (MailHog locally). Returns `{ email }` — no token
   * yet; call /auth/verify-otp to actually get a session.
   */
  @Public()
  @SkipOnboardingCheck()
  @Post('register')
  @RateLimit('auth')
  @HttpCode(HttpStatus.OK)
  async register(@Body() body: RegisterDto) {
    return this.emailAuthService.register(body);
  }

  /**
   * POST /api/v1/auth/verify-otp
   *
   * Confirms the code sent by /auth/register (or /auth/resend-otp) and mints
   * the session — same `{ token, route, user }` shape as /auth/login.
   */
  @Public()
  @SkipOnboardingCheck()
  @Post('verify-otp')
  @RateLimit('auth')
  @HttpCode(HttpStatus.OK)
  async verifyOtp(@Body() body: VerifyOtpDto) {
    return this.emailAuthService.verifyOtp(body);
  }

  /**
   * POST /api/v1/auth/resend-otp
   *
   * Re-sends the signup OTP. 30s cooldown enforced server-side (matches the
   * "Resend in 30s" countdown on the verify-email screen).
   */
  @Public()
  @SkipOnboardingCheck()
  @Post('resend-otp')
  @RateLimit('auth')
  @HttpCode(HttpStatus.OK)
  async resendOtp(@Body() body: ResendOtpDto) {
    return this.emailAuthService.resendOtp(body);
  }

  /**
   * POST /api/v1/auth/forgot-password
   *
   * Starts a password reset for an existing email/password account: emails
   * a 6-digit OTP (same delivery + cooldown as signup). Returns `{ email }`.
   */
  @Public()
  @SkipOnboardingCheck()
  @Post('forgot-password')
  @RateLimit('auth')
  @HttpCode(HttpStatus.OK)
  async forgotPassword(@Body() body: ForgotPasswordDto) {
    return this.emailAuthService.forgotPassword(body);
  }

  /**
   * POST /api/v1/auth/reset-password
   *
   * Verifies the OTP from /auth/forgot-password and sets the new password
   * in one call — no separate "verify" step, no session minted. The user
   * signs in fresh afterward via /auth/login.
   */
  @Public()
  @SkipOnboardingCheck()
  @Post('reset-password')
  @RateLimit('auth')
  @HttpCode(HttpStatus.OK)
  async resetPassword(@Body() body: ResetPasswordDto) {
    return this.emailAuthService.resetPassword(body);
  }

  /**
   * GET /api/v1/auth/me
   *
   * Returns the current user's profile + routing decision.
   * Called by the frontend after Clerk sign-in to determine:
   * - "onboarding" → user needs to complete onboarding
   * - "home" → user is fully set up, go to main app
   *
   * Exempt from onboarding guard since pending_onboarding users
   * must be able to call this to discover they need to onboard.
   */
  @Get('me')
  @SkipOnboardingCheck()
  async me(@CurrentUser() user: Principal) {
    return this.identityService.getRoutingDecision(user.userId);
  }

  /**
   * GET /api/v1/auth/sessions
   *
   * Lists active sessions for the current user.
   * Data comes from local durable sessions.
   * Powers Settings → Security → Active Sessions.
   */
  @Get('sessions')
  async listSessions(@CurrentUser() user: Principal) {
    return this.identityService.listSessions(user.authSubject, user.sessionId);
  }

  /**
   * DELETE /api/v1/auth/sessions/:sessionId
   *
   * Revoke a specific local session.
   * Powers Settings → Security → Revoke Device.
   */
  @Delete('sessions/:sessionId')
  async revokeSession(@Param('sessionId') sessionId: string, @CurrentUser() user: Principal) {
    return this.identityService.revokeSession(sessionId, user.authSubject);
  }

  @Post('logout')
  @HttpCode(HttpStatus.OK)
  @SkipOnboardingCheck()
  @AllowPendingDeletion()
  async logout(@CurrentUser() user: Principal) {
    return this.identityService.revokeSession(user.sessionId, user.authSubject);
  }
}
