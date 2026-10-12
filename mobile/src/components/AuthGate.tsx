import { useEffect } from 'react'
import { router, usePathname } from 'expo-router'
import { useAuth } from '../state/AuthProvider'

// Screens reachable while signed out: the (auth) group's own routes, plus
// the signup sub-flow (verify-otp/account-verified aren't under (auth) —
// see their route files for why) and the root gate itself.
const PUBLIC_PATHS = new Set(['/', '/welcome', '/login', '/create-account', '/verify-otp', '/account-verified', '/reset-password'])

// Expo Router doesn't re-run route matching just because auth context
// changed (same quirk app/(auth)/_layout.tsx's comment describes for the
// login screen) — without this, signing out (or a token expiring) while on
// any screen outside `/login` leaves the UI sitting on the now-stale,
// unauthenticated screen instead of bouncing back to login.
export function AuthGate() {
  const { status } = useAuth()
  const pathname = usePathname()

  useEffect(() => {
    const isDevPreview = __DEV__ && pathname.startsWith('/dev/')
    if (status === 'anonymous' && !PUBLIC_PATHS.has(pathname) && !isDevPreview) {
      router.replace('/')
    }
  }, [status, pathname])

  return null
}
