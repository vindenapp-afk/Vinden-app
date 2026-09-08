/**
 * OAuth redirect landing.
 *
 * Clerk's native Google OAuth flow redirects the app back to
 * `/oauth-native-callback` after the browser closes. Without this route the app
 * falls through to `+not-found` ("This screen doesn't exist").
 *
 * Its only job: wait for Clerk to finish activating the session, then hand off
 * to the tabs layout, which runs the `/auth/me` routing decision (→ /onboarding
 * for new users, or the feed for onboarded users). If the session didn't take,
 * the tabs layout redirects back to /sign-in — so this stays the single source
 * of truth for post-auth routing.
 */
import { Redirect } from 'expo-router';
import { useAuth } from '@clerk/clerk-expo';

export default function OAuthNativeCallback() {
  const { isLoaded, isSignedIn } = useAuth();

  console.log('[nav] oauth-native-callback — isLoaded:', isLoaded, 'isSignedIn:', isSignedIn);

  // Wait for the SDK to boot AND for setActive() to finish activating the OAuth
  // session. Redirecting on isLoaded alone races ahead of the session becoming
  // active, and the tabs layout would bounce us back to /sign-in.
  if (!isLoaded || !isSignedIn) {
    return null;
  }

  return <Redirect href="/(tabs)" />;
}
