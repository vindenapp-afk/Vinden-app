/**
 * Onboarding — final screen: "You're all set!". Figma frame 3825:3857.
 * The finalization gate: "Let's start" calls POST /onboarding/complete (sets accountStatus
 * active) then enters the app. Illustration bundled from Figma (assets/images/onboarding-complete.png).
 */
import React, { useState } from 'react';
import { Alert, Image, Pressable } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { Box, Text, Button, Icon } from '@hatch/ui';
import { StepProgress } from '@/components/onboarding/StepProgress';
import { useOnboarding } from '@/components/onboarding/OnboardingContext';
import { useReconnectSocket } from '@/lib/socket';

export default function OnboardingCompleteScreen() {
  const { submitComplete } = useOnboarding();
  const reconnectSocket = useReconnectSocket();
  const [submitting, setSubmitting] = useState(false);

  const handleBack = () => {
    if (router.canGoBack()) router.back();
  };

  const handleStart = async () => {
    try {
      setSubmitting(true);
      await submitComplete();
      // The gateway refuses sockets for non-onboarded users, so any attempt
      // made during onboarding was rejected terminally. Now that the flag is
      // set server-side, retry — otherwise there's no realtime until restart.
      reconnectSocket();
      router.replace('/(tabs)');
    } catch (e) {
      Alert.alert('Something went wrong', e instanceof Error ? e.message : 'Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Box flex={1} backgroundColor="bg">
      <SafeAreaView style={{ flex: 1 }} edges={['top', 'bottom']}>
        <Box
          flexDirection="row"
          alignItems="center"
          gap={3}
          paddingHorizontal={4}
          paddingVertical={2}
        >
          <Pressable
            onPress={handleBack}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Go back"
          >
            <Icon name="arrowLeft" size="lg" color="text" />
          </Pressable>
          <Text variant="title">You're all set!</Text>
        </Box>

        {/* Step progress — all 5 done */}
        <StepProgress totalSteps={5} currentStep={5} />

        <Box flex={1} padding={4} gap={6}>
          <Box flex={1} alignItems="center" justifyContent="center" gap={8}>
            {/* Illustration (exported from Figma) */}
            <Image
              source={require('../../assets/images/onboarding-complete.png')}
              style={{ width: '100%', maxWidth: 320, aspectRatio: 1 }}
              resizeMode="contain"
              accessibilityLabel="You're all set"
            />

            <Box gap={3} alignItems="center">
              <Text variant="heading" style={{ textAlign: 'center' }}>
                Welcome to Your New Beginning
              </Text>
              <Text variant="body" color="textMuted" style={{ textAlign: 'center' }}>
                Start exploring communities, events, and opportunities made just for you. Hatch your
                journey now.
              </Text>
            </Box>
          </Box>

          <Button
            variant="solid"
            color="accent"
            size={3}
            loading={submitting}
            onPress={handleStart}
          >
            Let's start
          </Button>
        </Box>
      </SafeAreaView>
    </Box>
  );
}
