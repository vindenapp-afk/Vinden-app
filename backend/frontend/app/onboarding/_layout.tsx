/**
 * Onboarding flow layout — a nested Stack wrapped in the wizard state provider so every
 * step (name, avatar, …) shares the same accumulated draft.
 */
import { Stack } from 'expo-router';
import { OnboardingProvider } from '@/components/onboarding/OnboardingContext';

export default function OnboardingLayout() {
  return (
    <OnboardingProvider>
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="index" />
        <Stack.Screen name="avatar" />
        <Stack.Screen name="role" />
        <Stack.Screen name="student" />
        <Stack.Screen name="founder" />
        <Stack.Screen name="professional" />
        <Stack.Screen name="freelancer" />
        <Stack.Screen name="interests" />
        <Stack.Screen name="communities" />
        <Stack.Screen name="complete" />
      </Stack>
    </OnboardingProvider>
  );
}
