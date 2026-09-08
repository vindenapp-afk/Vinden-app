/**
 * Auth — Create password (new user). Figma 3761:4038.
 * Password + confirm with a live rules checklist → Clerk signUp.create + email-code
 * verification → /verify. Requires email/password + email-code enabled in Clerk.
 */
import React, { useMemo, useState } from 'react';
import { Pressable } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { useSignUp } from '@clerk/clerk-expo';
import { Box, Text, Button, Icon } from '@hatch/ui';
import { HatchLogo } from '@/components/auth/HatchLogo';
import { PasswordField } from '@/components/auth/PasswordField';
import { useAuthFlow } from '@/components/auth/AuthContext';

export default function CreatePasswordScreen() {
  const { signUp, isLoaded } = useSignUp();
  const { email } = useAuthFlow();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const rules = useMemo(
    () => [
      { label: 'Minimum 8 characters', ok: password.length >= 8 },
      { label: 'At least one number', ok: /[0-9]/.test(password) },
      { label: 'At least one symbol', ok: /[^A-Za-z0-9]/.test(password) },
      { label: 'At least one uppercase letter', ok: /[A-Z]/.test(password) },
    ],
    [password],
  );
  const allOk = rules.every((r) => r.ok);
  const canContinue = allOk && confirm.length > 0 && password === confirm;

  const onContinue = async () => {
    if (!isLoaded) return;
    if (password !== confirm) {
      setError('Passwords do not match');
      return;
    }
    setError(null);
    try {
      setBusy(true);
      await signUp.create({ emailAddress: email, password });
      await signUp.prepareEmailAddressVerification({ strategy: 'email_code' });
      router.push('/verify');
    } catch (e: any) {
      setError(e?.errors?.[0]?.message ?? 'Could not create your account.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Box flex={1} backgroundColor="bg">
      <SafeAreaView style={{ flex: 1 }} edges={['top', 'bottom']}>
        <Box flex={1} alignItems="center" paddingHorizontal={4} paddingVertical={9} gap={4}>
          <HatchLogo />
          {/* NOTE: Figma labels this title "Login" — an obvious copy error on the sign-up
              password screen (its button is "Create Password"); we keep the correct title. */}
          <Text variant="title" style={{ textAlign: 'center' }}>Create a password</Text>

          <Box width="100%" paddingVertical={6} gap={6}>
            {/* Fields + rules + button (gap 20) */}
            <Box gap={5}>
              {/* Password fields (gap 12) */}
              <Box gap={3}>
                <PasswordField
                  label="Password"
                  placeholder="Enter password"
                  value={password}
                  onChangeText={(t) => {
                    setPassword(t);
                    if (error) setError(null);
                  }}
                  textContentType="newPassword"
                />
                <PasswordField
                  label="Confirm password"
                  placeholder="Confirm password"
                  value={confirm}
                  onChangeText={(t) => {
                    setConfirm(t);
                    if (error) setError(null);
                  }}
                  errorText={error ?? undefined}
                />
              </Box>

              {/* Rule checklist (gap 8, 14px rows) */}
              <Box gap={2}>
                {rules.map((r) => (
                  <Box key={r.label} flexDirection="row" alignItems="center" gap={2}>
                    <Icon name="check" size="sm" color={r.ok ? 'accentText' : 'textSubtle'} />
                    <Text variant="label" color={r.ok ? 'text' : 'textMuted'}>
                      {r.label}
                    </Text>
                  </Box>
                ))}
              </Box>

              <Button
                variant="solid"
                color="accent"
                size={3}
                loading={busy}
                disabled={!canContinue}
                onPress={onContinue}
              >
                Create Password
              </Button>
            </Box>

            {/* Footer (12px) */}
            <Box flexDirection="row" justifyContent="center" alignItems="center" gap={1}>
              <Text variant="caption" color="textMuted">Already have an account?</Text>
              <Pressable
                onPress={() => router.replace('/login')}
                hitSlop={8}
                accessibilityRole="button"
              >
                <Text variant="caption" color="accentText">Login</Text>
              </Pressable>
            </Box>
          </Box>
        </Box>
      </SafeAreaView>
    </Box>
  );
}
