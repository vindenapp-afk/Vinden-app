/**
 * Auth — Login (existing user password). Figma 3756:47346 (+ incorrect-password state).
 * Clerk signIn.create({ identifier, password }) → setActive → app. Forgot → /reset.
 */
import React, { useState } from 'react';
import { Pressable } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { useSignIn } from '@clerk/clerk-expo';
import { Box, Text, Button, Icon } from '@hatch/ui';
import { HatchLogo } from '@/components/auth/HatchLogo';
import { PasswordField } from '@/components/auth/PasswordField';
import { useAuthFlow } from '@/components/auth/AuthContext';

export default function LoginScreen() {
  const { signIn, setActive, isLoaded } = useSignIn();
  const { email } = useAuthFlow();
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const onLogin = async () => {
    if (!isLoaded || !password) return;
    setError(null);
    try {
      setBusy(true);
      const res = await signIn.create({ identifier: email, password });
      if (res.status === 'complete') {
        await setActive({ session: res.createdSessionId });
        router.replace('/');
      } else {
        setError('Additional verification is required.');
      }
    } catch (e: any) {
      const code = e?.errors?.[0]?.code;
      setError(
        code === 'form_password_incorrect'
          ? 'Incorrect Password'
          : (e?.errors?.[0]?.message ?? 'Could not log in.'),
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <Box flex={1} backgroundColor="bg">
      <SafeAreaView style={{ flex: 1 }} edges={['top', 'bottom']}>
        <Box flex={1} alignItems="center" paddingHorizontal={4} paddingVertical={9} gap={4}>
          <HatchLogo />
          <Text variant="title" style={{ textAlign: 'center' }}>Login</Text>

          <Box width="100%" paddingVertical={6} gap={6}>
            {/* Fields + Continue (gap 24) */}
            <Box gap={6}>
              {email ? (
                <Box gap={2}>
                  <Text variant="bodyStrong">Enter mail address</Text>
                  <Pressable onPress={() => router.back()} accessibilityRole="button" accessibilityLabel="Edit email address">
                    <Box flexDirection="row" alignItems="center" height={40} borderWidth={1} borderColor="border" borderRadius="full" paddingLeft={3} paddingRight={1} backgroundColor="surface">
                      <Text variant="body" style={{ flex: 1, fontSize: 16 }} numberOfLines={1}>{email}</Text>
                      <Box width={32} height={32} borderRadius={2} alignItems="center" justifyContent="center">
                        <Icon name="edit" size="sm" color="textMuted" />
                      </Box>
                    </Box>
                  </Pressable>
                </Box>
              ) : null}

              <PasswordField
                label="Password"
                placeholder="Enter your password"
                value={password}
                onChangeText={(t) => {
                  setPassword(t);
                  if (error) setError(null);
                }}
                textContentType="password"
                errorText={error ?? undefined}
                onSubmitEditing={onLogin}
              />

              <Button
                variant="solid"
                color="accent"
                size={3}
                loading={busy}
                disabled={!password}
                onPress={onLogin}
              >
                Continue
              </Button>
            </Box>

            {/* Links (gap 4) */}
            <Box gap={1} alignItems="center">
              <Pressable onPress={() => router.push('/reset')} hitSlop={8} accessibilityRole="button">
                <Text variant="label" color="textMuted">Reset Password</Text>
              </Pressable>
              <Box flexDirection="row" alignItems="center" gap={1}>
                <Text variant="label" color="textMuted">Don&apos;t have an account?</Text>
                <Pressable
                  onPress={() => router.replace('/create-password')}
                  hitSlop={8}
                  accessibilityRole="button"
                >
                  <Text variant="label" color="accentText">Create Account</Text>
                </Pressable>
              </Box>
            </Box>
          </Box>
        </Box>
      </SafeAreaView>
    </Box>
  );
}
