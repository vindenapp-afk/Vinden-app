/**
 * Auth — Reset password. Figma 5772:26421 (combines the OTP + new-password frames into one).
 * On open, Clerk sends a reset code; enter code + new password →
 * signIn.attemptFirstFactor({ strategy: 'reset_password_email_code' }) → setActive → app.
 */
import React, { useEffect, useState } from 'react';
import { Pressable } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { useSignIn } from '@clerk/clerk-expo';
import { Box, Text, Button } from '@hatch/ui';
import { HatchLogo } from '@/components/auth/HatchLogo';
import { OtpInput } from '@/components/auth/OtpInput';
import { PasswordField } from '@/components/auth/PasswordField';
import { useAuthFlow } from '@/components/auth/AuthContext';

export default function ResetScreen() {
  const { signIn, setActive, isLoaded } = useSignIn();
  const { email } = useAuthFlow();
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [seconds, setSeconds] = useState(30);

  // Send the reset code when the screen opens.
  useEffect(() => {
    if (!isLoaded || !email) return;
    signIn.create({ strategy: 'reset_password_email_code', identifier: email }).catch(() => {});
  }, [isLoaded, email]);

  useEffect(() => {
    if (seconds <= 0) return;
    const t = setTimeout(() => setSeconds((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [seconds]);

  const onReset = async () => {
    if (!isLoaded || code.length < 6 || password.length < 8) return;
    setError(null);
    try {
      setBusy(true);
      const res = await signIn.attemptFirstFactor({
        strategy: 'reset_password_email_code',
        code,
        password,
      });
      if (res.status === 'complete') {
        await setActive({ session: res.createdSessionId });
        router.replace('/');
      } else {
        setError('Could not reset your password.');
      }
    } catch (e: any) {
      setError(e?.errors?.[0]?.message ?? 'Invalid code or password.');
    } finally {
      setBusy(false);
    }
  };

  const onResend = async () => {
    if (!isLoaded || seconds > 0 || !email) return;
    try {
      await signIn.create({ strategy: 'reset_password_email_code', identifier: email });
      setSeconds(30);
      setCode('');
      setError(null);
    } catch {
      setError('Could not resend the code.');
    }
  };

  return (
    <Box flex={1} backgroundColor="bg">
      <SafeAreaView style={{ flex: 1 }} edges={['top', 'bottom']}>
        <Box flex={1} alignItems="center" paddingHorizontal={4} paddingVertical={9} gap={4}>
          <HatchLogo />

          {/* Title + subtitle (centered, gap 6) */}
          <Box width="100%" gap={1.5} alignItems="center">
            <Text variant="title" style={{ textAlign: 'center' }}>Reset Password</Text>
            <Text variant="label" color="textMuted" style={{ textAlign: 'center' }}>
              Enter the code sent to {email || 'your email'} and set a new password.
            </Text>
          </Box>

          <Box width="100%" paddingVertical={6} gap={6}>
            {/* OTP + password + Continue (gap 20) */}
            <Box gap={5}>
              <Box gap={3}>
                <OtpInput
                  value={code}
                  onChange={(v) => {
                    setCode(v);
                    if (error) setError(null);
                  }}
                  error={!!error}
                />
                <PasswordField
                  label="New password"
                  placeholder="Create a new password"
                  value={password}
                  onChangeText={(t) => {
                    setPassword(t);
                    if (error) setError(null);
                  }}
                  textContentType="newPassword"
                  errorText={error ?? undefined}
                />
              </Box>

              <Button
                variant="solid"
                color="accent"
                size={3}
                loading={busy}
                disabled={code.length < 6 || password.length < 8}
                onPress={onReset}
              >
                Reset Password
              </Button>
            </Box>

            {/* Resend (gap 12, centered) */}
            <Box width="100%" gap={3} alignItems="center">
              {seconds > 0 ? (
                <Text variant="label" color="textMuted">Resend in {seconds}s</Text>
              ) : (
                <Pressable onPress={onResend} hitSlop={8} accessibilityRole="button">
                  <Text variant="label" color="accentText">Resend code</Text>
                </Pressable>
              )}
            </Box>
          </Box>
        </Box>
      </SafeAreaView>
    </Box>
  );
}
