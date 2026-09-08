import { Controller, Get, Delete, Param } from '@nestjs/common';
import { IdentityService } from './identity.service';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Principal } from '../../common/guards/auth.guard';
import { SkipOnboardingCheck } from '../../common/decorators/skip-onboarding.decorator';

/**
 * Identity controller — endpoints for auth info and session management.
 *
 * POST /auth/google is NOT needed — Clerk handles the entire OAuth flow
 * on the client side. The frontend calls GET /auth/me after Clerk sign-in
 * to get the routing decision.
 */
@Controller('auth')
export class IdentityController {
  constructor(private identityService: IdentityService) {}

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
