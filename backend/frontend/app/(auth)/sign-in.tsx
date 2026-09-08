/**
 * Auth — Email entry ("Login or Signup"). Figma 3750:2206 (+ invalid-email error state).
 * Enter email → Continue: probe with Clerk `signIn.create({ identifier })`; if the account
 * exists → /login (password), else → /create-password (sign-up). Plus Google/Apple OAuth.
 *
 * Requires email/password + email-code enabled in the Clerk dashboard. OAuth needs the
 * providers configured. Google/Apple brand marks render via react-native-svg
 * (components/auth/BrandIcon); the Hatch logo is bundled from Figma (assets/images/hatch-logo.png).
 */
import React, { useCallback, useState } from 'react';
import { TextInput } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { useOAuth, useSignIn } from '@clerk/clerk-expo';
import * as WebBrowser from 'expo-web-browser';
import { useTheme } from '@shopify/restyle';
import { Box, Text, Button, Icon } from '@hatch/ui';
import type { Theme } from '@hatch/ui';
import { useWarmUpBrowser } from '@/hooks/useWarmUpBrowser';
import { useAuthFlow } from '@/components/auth/AuthContext';
import { HatchLogo } from '@/components/auth/HatchLogo';
import { GoogleIcon, AppleIcon } from '@/components/auth/BrandIcon';

WebBrowser.maybeCompleteAuthSession();

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function SocialButton({ label, leading, onPress }: { label: string; leading?: React.ReactNode; onPress: () => void }) {
  return (
    <Button variant="surface" color="neutral" size={3} leading={leading} onPress={onPress}>
      {label}
    </Button>
  );
}

export default function AuthEmailScreen() {
  useWarmUpBrowser();
  const theme = useTheme<Theme>();
  const { setEmail: setFlowEmail } = useAuthFlow();
  const { signIn, isLoaded } = useSignIn();
  const google = useOAuth({ strategy: 'oauth_google' });
  const apple = useOAuth({ strategy: 'oauth_apple' });

  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const onContinue = useCallback(async () => {
    if (!EMAIL_RE.test(email.trim())) {
      setError('Enter a valid email address');
      return;
    }
    setError(null);
    const addr = email.trim().toLowerCase();
    setFlowEmail(addr);
    if (!isLoaded) return;
    try {
      setBusy(true);
      await signIn.create({ identifier: addr });
      // Account exists → collect password.
      router.push('/login');
    } catch (e: any) {
      const code = e?.errors?.[0]?.code;
      if (code === 'form_identifier_not_found') {
        router.push('/create-password'); // new user → sign up
      } else {
        setError(e?.errors?.[0]?.message ?? 'Something went wrong. Please try again.');
      }
    } finally {
      setBusy(false);
    }
  }, [email, isLoaded, signIn, setFlowEmail]);

  const onOAuth = useCallback(async (flow: typeof google) => {
    try {
      const { createdSessionId, setActive } = await flow.startOAuthFlow();
      if (createdSessionId) setActive?.({ session: createdSessionId });
    } catch {
      setError('Could not sign in. Please try again.');
    }
  }, []);

  return (
    <Box flex={1} backgroundColor="bg">
      <SafeAreaView style={{ flex: 1 }} edges={['top', 'bottom']}>
        <Box flex={1} alignItems="center" paddingHorizontal={4} paddingVertical={9} gap={4}>
          {/* Logo (Hatch mark exported from Figma) */}
          <HatchLogo />

          <Text variant="title" style={{ textAlign: 'center' }}>
            Login or Signup
          </Text>

          <Box width="100%" paddingVertical={6} gap={6}>
            <Box gap={5}>
              <Box gap={2}>
                <Box
                  borderWidth={1}
                  borderRadius="full"
                  minHeight={40}
                  justifyContent="center"
                  paddingHorizontal={3}
                  backgroundColor="surface"
                  borderColor={error ? 'danger' : 'border'}
                >
                  <TextInput
                    value={email}
                    onChangeText={(t) => {
                      setEmail(t);
                      if (error) setError(null);
                    }}
                    placeholder="joe@gmail.com"
                    placeholderTextColor={theme.colors.textSubtle}
                    keyboardType="email-address"
                    autoCapitalize="none"
                    autoCorrect={false}
                    inputMode="email"
                    onSubmitEditing={onContinue}
                    accessibilityLabel="Email address"
                    style={{ fontSize: 16, color: theme.colors.text, padding: 0 }}
                  />
                </Box>
                {error ? (
                  <Text variant="caption" color="dangerText">
                    {error}
                  </Text>
                ) : null}
              </Box>
              <Button
                color={email ? 'accent' : 'neutral'}
                variant={email ? 'solid' : 'soft'}
                size={3}
                disabled={!email}
                loading={busy}
                onPress={onContinue}
              >
                Continue
              </Button>
            </Box>

            <Text variant="label" color="textMuted" style={{ textAlign: 'center' }}>
              or
            </Text>

            <Box gap={3}>
              <SocialButton label="Sign in with Google" leading={<GoogleIcon />} onPress={() => onOAuth(google)} />
              <SocialButton label="Sign in with Apple" leading={<AppleIcon color={theme.colors.text} />} onPress={() => onOAuth(apple)} />
            </Box>
          </Box>
        </Box>
      </SafeAreaView>
    </Box>
  );
}
