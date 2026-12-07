import { SetMetadata } from '@nestjs/common';

export const SKIP_ONBOARDING_CHECK_KEY = 'skipOnboardingCheck';

/**
 * Marks a route or controller as exempt from the onboarding gateway guard.
 * Use on: onboarding endpoints, auth/me, media upload, webhooks.
 */
export const SkipOnboardingCheck = () => SetMetadata(SKIP_ONBOARDING_CHECK_KEY, true);
