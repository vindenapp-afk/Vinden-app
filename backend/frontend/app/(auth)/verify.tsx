/**
 * Auth — Verify email (6-digit code). Figma 3756:47345 (+ invalid-OTP state).
 * Clerk signUp.attemptEmailAddressVerification → setActive → app (guard routes to onboarding).
 * Resend re-runs prepareEmailAddressVerification after a countdown.
 */
import React, { useEffect, useState } from 'react';
import { Pressable } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { useSignUp } from '@clerk/clerk-expo';
import { Box, Text, Button, Icon } from '@hatch/ui';
import { HatchLogo } from '@/components/auth/HatchLogo';
import { OtpInput } from '@/components/auth/OtpInput';
import { useAuthFlow } from '@/components/auth/AuthContext';

export default function VerifyScreen() {
  const { signUp, setActive, isLoaded } = useSignUp();
  const { email } = useAuthFlow();
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [seconds, setSeconds] = useState(30);

  useEffect(() => {
    if (seconds <= 0) return;
    const t = setTimeout(() => setSeconds((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [seconds]);

  const onVerify = async () => {
    if (!isLoaded || code.length < 6) return;
    setError(null);
    try {
      setBusy(true);
      const res = await signUp.attemptEmailAddressVerification({ code });
      if (res.status === 'complete') {
        await setActive({ session: res.createdSessionId });
        router.replace('/'); // the tabs guard routes new users to /onboarding
      } else {
        setError('Invalid OTP, please re-enter the OTP');
      }
    } catch (e: any) {
      setError(e?.errors?.[0]?.message ?? 'Invalid OTP, please re-enter the OTP');
    } finally {
      setBusy(false);
    }
  };

  const onResend = async () => {
    if (!isLoaded || seconds > 0) return;
    try {
      await signUp.prepareEmailAddressVerification({ strategy: 'email_code' });
      setSeconds(30);
      setCode('');
      setError(null);
    } catch {
      setError('Could not resend the code. Please try again.');
    }
  };

  return (
    <Box flex={1} backgroundColor="bg">
      <SafeAreaView style={{ flex: 1 }} edges={['top', 'bottom']}>
        <Box flex={1} alignItems="center" paddingHorizontal={4} paddingVertical={9} gap={4}>
          <HatchLogo />

          {/* Title + subtitle (centered, gap 6) */}
          <Box width="100%" gap={1.5} alignItems="center">
            <Text variant="title" style={{ textAlign: 'center' }}>Verify Your Email</Text>
            <Text variant="label" color="textMuted" style={{ textAlign: 'center' }}>
              We've sent a 6-digit verification code to {email || 'your email'}.
            </Text>
          </Box>

          <Box width="100%" paddingVertical={6} gap={6}>
            {/* OTP + Continue (gap 20) */}
            <Box gap={5}>
              <Box gap={2}>
                <OtpInput
                  value={code}
                  onChange={(v) => {
                    setCode(v);
                    if (error) setError(null);
                  }}
                  error={!!error}
                />
                {error ? (
                  <Text variant="caption" color="dangerText">
                    {error}
                  </Text>
                ) : null}
              </Box>

              <Button
                variant="solid"
                color="accent"
                size={3}
                loading={busy}
                disabled={code.length < 6}
                onPress={onVerify}
              >
                Continue
              </Button>
            </Box>

            {/* Resend + edit email (gap 12, centered) */}
            <Box width="100%" gap={3} alignItems="center">
              {seconds > 0 ? (
                <Text variant="label" color="textMuted">
                  Resend in {seconds}s
                </Text>
              ) : (
                <Pressable onPress={onResend} hitSlop={8} accessibilityRole="button">
                  <Text variant="label" color="accentText">Resend code</Text>
                </Pressable>
              )}
              <Button
                variant="soft"
                color="accent"
                size={1}
                leading={<Icon name="mail" size="sm" color="accentText" />}
                onPress={() => router.back()}
              >
                Edit mail address
              </Button>
            </Box>
          </Box>
        </Box>
      </SafeAreaView>
    </Box>
  );
}
