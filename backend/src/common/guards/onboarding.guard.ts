import {
  Injectable,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';
import { SKIP_ONBOARDING_CHECK_KEY } from '../decorators/skip-onboarding.decorator';
import { Principal } from './auth.guard';

/**
 * Onboarding Gateway Guard (arch §4.1).
 *
 * Blocks `pending_onboarding` users from accessing gated routes,
 * returning 403 with a redirect payload to the onboarding flow.
 * Also blocks `suspended` users.
 *
 * Applied as a second global guard AFTER SessionAuthGuard.
 * Routes can opt out with @SkipOnboardingCheck() or @Public().
 */
@Injectable()
export class OnboardingGuard implements CanActivate {
  constructor(private reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    // Skip for @Public() routes
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    // Skip for @SkipOnboardingCheck() routes (onboarding endpoints, auth/me, webhooks)
    const skipCheck = this.reflector.getAllAndOverride<boolean>(SKIP_ONBOARDING_CHECK_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (skipCheck) return true;

    const request = context.switchToHttp().getRequest();
    const user = request.user as Principal | undefined;

    // No user context — auth guard handles this, just pass through
    if (!user) return true;

    if (user.accountStatus === 'pending_onboarding') {
      throw new ForbiddenException({
        type: 'https://api.hatch.app/errors/onboarding-required',
        title: 'Onboarding Required',
        status: 403,
        detail: 'Complete onboarding before accessing this resource.',
        redirect: '/onboarding',
      });
    }

    if (user.accountStatus === 'suspended') {
      throw new ForbiddenException({
        type: 'https://api.hatch.app/errors/account-suspended',
        title: 'Account Suspended',
        status: 403,
        detail: 'Your account has been suspended.',
      });
    }

    return true;
  }
}
