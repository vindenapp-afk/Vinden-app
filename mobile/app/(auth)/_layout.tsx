import { Redirect, Stack } from 'expo-router'
import { useAuth } from '../../src/state/AuthProvider'

// Guards the (auth) group: once sign-in resolves, `status` flips to
// 'authenticated' but nothing else re-navigates away from /login on its own
// (Expo Router doesn't re-run route matching just because context changed) —
// without this, the screen sits on "Logging in…" forever. Bounce back to `/`
// and let app/index.tsx's status/route redirect pick the real destination.
export default function AuthLayout() {
  const { status } = useAuth()
  if (status === 'authenticated') return <Redirect href="/" />
  return <Stack screenOptions={{ headerShown: false }} />
}
