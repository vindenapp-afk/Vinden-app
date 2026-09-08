import { Controller, Get, Delete, Param, Post, Body, HttpCode, HttpStatus } from '@nestjs/common';
import { IdentityService } from './identity.service';
import { LocalAuthService } from './local-auth.service';
import { GoogleAuthService } from './google-auth.service';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Principal } from '../../common/guards/auth.guard';
import { SkipOnboardingCheck } from '../../common/decorators/skip-onboarding.decorator';
import { Public } from '../../common/decorators/public.decorator';
import { LoginDto, GoogleLoginDto } from './schemas/auth.schema';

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
  @HttpCode(HttpStatus.OK)
  async google(@Body() body: GoogleLoginDto) {
    return this.googleAuthService.login(body);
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
   * Data comes from Clerk's session API.
   * Powers Settings → Security → Active Sessions.
   */
  @Get('sessions')
  async listSessions(@CurrentUser() user: Principal) {
    return this.identityService.listSessions(user.clerkUserId);
  }

  /**
   * DELETE /api/v1/auth/sessions/:sessionId
   *
   * Revoke a specific session via Clerk.
   * Powers Settings → Security → Revoke Device.
   */
  @Delete('sessions/:sessionId')
  async revokeSession(
    @Param('sessionId') sessionId: string,
    @CurrentUser() user: Principal,
  ) {
    return this.identityService.revokeSession(sessionId, user.clerkUserId);
  }
}
