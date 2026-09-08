/**
 * Auth flow layout — nested Stack wrapped in AuthProvider (shared email across screens).
 * Routes: /sign-in (email) → /login (existing) | /create-password → /verify (new) ; /reset.
 */
import { Stack } from 'expo-router';
import { AuthProvider } from '@/components/auth/AuthContext';

export default function AuthLayout() {
  return (
    <AuthProvider>
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="sign-in" />
        <Stack.Screen name="login" />
        <Stack.Screen name="create-password" />
        <Stack.Screen name="verify" />
        <Stack.Screen name="reset" />
      </Stack>
    </AuthProvider>
  );
}
