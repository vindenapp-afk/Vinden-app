/**
 * Onboarding — Step 3: "Tell us about yourself" (role picker). Figma frame 3799:16471
 * (+ "Adding Multiple roles" 6992:4037 — multi-select variant).
 *
 * MULTI-SELECT: pick one OR several roles. Continue visits each selected role's detail form
 * in order (each form chains to the next via nextRole), then → interests.
 * Role icons use emoji (Figma illustration assets aren't bundled) — flagged.
 */
import React from 'react';
import { Pressable } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { Box, Text, Button, Checkbox, Icon } from '@hatch/ui';
import { StepProgress } from '@/components/onboarding/StepProgress';
import { useOnboarding, type Role } from '@/components/onboarding/OnboardingContext';
import { goToRole } from '@/components/onboarding/roleNav';

const ROLES: { value: Role; label: string; emoji: string }[] = [
  { value: 'student', label: 'Student', emoji: '🎓' },
  { value: 'founder', label: 'Founder', emoji: '🚀' },
  { value: 'professional', label: 'Working Professional', emoji: '💼' },
  { value: 'freelancer', label: 'Freelancer', emoji: '💻' },
];

export default function OnboardingRoleScreen() {
  const { roles, setRoles } = useOnboarding();

  const toggle = (v: Role) =>
    setRoles((prev) => (prev.includes(v) ? prev.filter((x) => x !== v) : [...prev, v]));

  const handleBack = () => {
    if (router.canGoBack()) router.back();
  };
  const handleContinue = () => {
    if (roles.length) goToRole(roles[0]);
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
          <Text variant="title">Tell us about yourself</Text>
        </Box>

        <StepProgress totalSteps={5} currentStep={3} />

        <Box flex={1} paddingHorizontal={4} paddingTop={9} paddingBottom={4} gap={6}>
          <Box flex={1} gap={3}>
            <Text variant="caption" color="textMuted">
              Select all that apply.
            </Text>
            {ROLES.map((r) => {
              const selected = roles.includes(r.value);
              return (
                <Pressable
                  key={r.value}
                  onPress={() => toggle(r.value)}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                >
                  <Box
                    flexDirection="row"
                    alignItems="center"
                    gap={3}
                    paddingHorizontal={4}
                    paddingVertical={3}
                    minHeight={56}
                    borderRadius="full"
                    borderWidth={1}
                    backgroundColor="surface"
                    borderColor={selected ? 'accent' : 'border'}
                  >
                    <Text style={{ fontSize: 28 }}>{r.emoji}</Text>
                    <Box flex={1}>
                      <Text variant="body">{r.label}</Text>
                    </Box>
                    <Checkbox
                      checked={selected}
                      onValueChange={() => toggle(r.value)}
                      accessibilityLabel={r.label}
                    />
                  </Box>
                </Pressable>
              );
            })}
          </Box>

          <Button
            color={roles.length ? 'accent' : 'neutral'}
            variant={roles.length ? 'solid' : 'soft'}
            size={3}
            disabled={roles.length === 0}
            onPress={handleContinue}
          >
            Continue
          </Button>
        </Box>
      </SafeAreaView>
    </Box>
  );
}
