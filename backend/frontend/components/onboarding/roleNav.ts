/**
 * Onboarding role navigation — routes to a role's detail form, or to interests when
 * there's no next role. Used by the (multi-select) role picker and each role form to
 * chain through the selected roles in order. Literal paths keep typed-routes happy.
 */
import { router } from 'expo-router';
import type { Role } from './OnboardingContext';

export function goToRole(next: Role | null) {
  switch (next) {
    case 'student':
      router.push('/onboarding/student');
      break;
    case 'founder':
      router.push('/onboarding/founder');
      break;
    case 'professional':
      router.push('/onboarding/professional');
      break;
    case 'freelancer':
      router.push('/onboarding/freelancer');
      break;
    default:
      router.push('/onboarding/interests');
      break;
  }
}
