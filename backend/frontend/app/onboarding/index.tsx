/**
 * Onboarding — Step 1: "What should we call you?" (name entry). Figma frame 3761:1727.
 * Composed from DS atoms only. Writes name into shared wizard state and advances to the
 * avatar step; the actual profile-base submit fires from the avatar step (name + avatar
 * together), per api_guide/stage-2.md.
 *
 * Enable rule: Continue requires firstName only — lastName is optional in the contract.
 */
import React from 'react';
import { Pressable } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { Box, Text, TextField, Button, Icon } from '@hatch/ui';
import { StepProgress } from '@/components/onboarding/StepProgress';
import { useOnboarding } from '@/components/onboarding/OnboardingContext';

export default function OnboardingNameScreen() {
  const { firstName, lastName, setFirstName, setLastName } = useOnboarding();
  const canContinue = firstName.trim() !== '';

  const handleBack = () => {
    if (router.canGoBack()) router.back();
  };

  return (
    <Box flex={1} backgroundColor="bg">
      <SafeAreaView style={{ flex: 1 }} edges={['top', 'bottom']}>
        {/* Header */}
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
          <Text variant="title">What should we call you ?</Text>
        </Box>

        {/* Step progress — step 1 of 5 */}
        <StepProgress totalSteps={5} currentStep={1} />

        {/* Content */}
        <Box flex={1} paddingHorizontal={4} paddingVertical={9} gap={6}>
          <Box flex={1} gap={6}>
            <Box gap={2}>
              <Text variant="bodyStrong" color="text">
                First Name
              </Text>
              <TextField
                size={3}
                placeholder="John"
                value={firstName}
                onChangeText={setFirstName}
                accessibilityLabel="First Name"
                autoCapitalize="words"
                autoCorrect={false}
                returnKeyType="next"
              />
            </Box>
            <Box gap={2}>
              <Text variant="bodyStrong" color="text">
                Last Name
              </Text>
              <TextField
                size={3}
                placeholder="Doe"
                value={lastName}
                onChangeText={setLastName}
                accessibilityLabel="Last Name"
                autoCapitalize="words"
                autoCorrect={false}
                returnKeyType="done"
              />
            </Box>
          </Box>

          {/* Continue — carries name forward to the avatar step (no API call here) */}
          <Button
            color={canContinue ? 'accent' : 'neutral'}
            variant={canContinue ? 'solid' : 'soft'}
            size={3}
            disabled={!canContinue}
            onPress={() => router.push('/onboarding/avatar')}
          >
            Continue
          </Button>
        </Box>
      </SafeAreaView>
    </Box>
  );
}
