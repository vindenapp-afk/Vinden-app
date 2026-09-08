/**
 * Onboarding — role detail: Founder. Figma frame 6828:2378 (section "Founder").
 * Submits POST /onboarding/role (role=founder) then advances to interests.
 * DS-composed. Sample option lists; one-liner is UI-only (no API field) — flagged.
 */
import React, { useState } from 'react';
import { Alert, Pressable, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { Box, Text, Button, Icon, TextField, TextArea, Select } from '@hatch/ui';
import { StepProgress } from '@/components/onboarding/StepProgress';
import { useOnboarding } from '@/components/onboarding/OnboardingContext';
import { goToRole } from '@/components/onboarding/roleNav';

const opt = (arr: string[]) => arr.map((v) => ({ value: v, label: v }));
const INDUSTRIES = opt(['Technology', 'Finance', 'Healthcare', 'Education', 'E-commerce', 'Other']);
const STAGES = opt(['Idea', 'Pre-seed', 'Seed', 'Series A', 'Growth']);
const TEAM_SIZES = opt(['1', '2-5', '5-10', '10-50', '50+']);
const FUNDING = opt(['Bootstrapped', 'Pre-seed', 'Seed', 'Series A', 'Later stage']);

export default function OnboardingFounderScreen() {
  const { submitRole, nextRole } = useOnboarding();
  const [startupName, setStartupName] = useState('');
  const [oneLiner, setOneLiner] = useState('');
  const [industry, setIndustry] = useState('');
  const [stage, setStage] = useState('');
  const [teamSize, setTeamSize] = useState('');
  const [fundingStage, setFundingStage] = useState('');
  const [website, setWebsite] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const canContinue = !!(startupName.trim() && industry && stage && teamSize && fundingStage);

  const handleBack = () => {
    if (router.canGoBack()) router.back();
  };
  const handleSkip = () => router.push('/onboarding/interests');

  const handleContinue = async () => {
    const payload: Record<string, unknown> = {
      role: 'founder',
      startupName: startupName.trim(),
      industry,
      stage,
      teamSize,
      fundingStage,
    };
    if (website.trim()) payload.website = website.trim();
    try {
      setSubmitting(true);
      await submitRole(payload);
      goToRole(nextRole('founder'));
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
          <Box flex={1}>
            <Text variant="title">Tell us about yourself</Text>
          </Box>
          <Button variant="soft" color="accent" size={1} onPress={handleSkip}>
            Skip
          </Button>
        </Box>

        <StepProgress totalSteps={5} currentStep={3} />

        <ScrollView
          style={{ flex: 1 }}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          <Box padding={4} gap={6}>
            <Box gap={1}>
              <Text variant="title">Tell us about your startup</Text>
              <Text variant="caption" color="textMuted">
                Connect with fellow founders and grow together.
              </Text>
            </Box>

            <Box gap={5}>
              <TextField
                label="Startup name"
                placeholder="Acme Robotics"
                value={startupName}
                onChangeText={setStartupName}
                size={3}
              />
              <TextArea
                label="One-liner"
                placeholder="What are you building?"
                value={oneLiner}
                onChangeText={setOneLiner}
                size={3}
              />
              <Box flexDirection="row" gap={3}>
                <Box flex={1}>
                  <Select
                    label="Industry"
                    options={INDUSTRIES}
                    value={industry}
                    onValueChange={setIndustry}
                    placeholder="Select"
                    size={3}
                  />
                </Box>
                <Box flex={1}>
                  <Select
                    label="Stage"
                    options={STAGES}
                    value={stage}
                    onValueChange={setStage}
                    placeholder="Select"
                    size={3}
                  />
                </Box>
              </Box>
              <Box flexDirection="row" gap={3}>
                <Box flex={1}>
                  <Select
                    label="Team size"
                    options={TEAM_SIZES}
                    value={teamSize}
                    onValueChange={setTeamSize}
                    placeholder="Select"
                    size={3}
                  />
                </Box>
                <Box flex={1}>
                  <Select
                    label="Funding stage"
                    options={FUNDING}
                    value={fundingStage}
                    onValueChange={setFundingStage}
                    placeholder="Select"
                    size={3}
                  />
                </Box>
              </Box>
              <TextField
                label="Website"
                placeholder="https://…"
                value={website}
                onChangeText={setWebsite}
                keyboardType="url"
                autoCapitalize="none"
                autoCorrect={false}
                size={3}
              />
            </Box>

            <Button
              variant="solid"
              color="accent"
              size={3}
              loading={submitting}
              disabled={!canContinue}
              onPress={handleContinue}
            >
              Continue
            </Button>
          </Box>
        </ScrollView>
      </SafeAreaView>
    </Box>
  );
}
