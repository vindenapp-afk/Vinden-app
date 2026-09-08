/**
 * Onboarding — role detail: Working Professional. Figma frame 6830:2721 (section "Working Professional").
 * Submits POST /onboarding/role (role=professional) then advances to interests.
 * DS-composed. Career goals are multi-select Tags (API caps at 5). Sample option lists.
 */
import React, { useState } from 'react';
import { Alert, Pressable, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { Box, Text, Button, Icon, TextField, Select, Tag } from '@hatch/ui';
import { StepProgress } from '@/components/onboarding/StepProgress';
import { useOnboarding } from '@/components/onboarding/OnboardingContext';
import { goToRole } from '@/components/onboarding/roleNav';

const opt = (arr: string[]) => arr.map((v) => ({ value: v, label: v }));
const INDUSTRIES = opt(['Technology', 'Finance', 'Healthcare', 'Education', 'E-commerce', 'Other']);
const EXPERIENCE = [
  { value: 'entry', label: 'Entry' },
  { value: 'junior', label: 'Junior' },
  { value: 'mid', label: 'Mid' },
  { value: 'senior', label: 'Senior' },
  { value: 'lead', label: 'Lead' },
];
const EMPLOYMENT = [
  { value: 'full_time', label: 'Full-time' },
  { value: 'part_time', label: 'Part-time' },
  { value: 'contract', label: 'Contract' },
  { value: 'internship', label: 'Internship' },
];
const CAREER_GOALS = [
  'leadership',
  'career-switch',
  'skill-growth',
  'networking',
  'mentorship',
  'entrepreneurship',
];
const MAX_GOALS = 5;

export default function OnboardingProfessionalScreen() {
  const { submitRole, nextRole } = useOnboarding();
  const [jobTitle, setJobTitle] = useState('');
  const [industry, setIndustry] = useState('');
  const [experienceLevel, setExperienceLevel] = useState('');
  const [employmentType, setEmploymentType] = useState('');
  const [goals, setGoals] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);

  const canContinue = !!(jobTitle.trim() && industry && experienceLevel && employmentType);

  const toggleGoal = (g: string) =>
    setGoals((prev) =>
      prev.includes(g)
        ? prev.filter((x) => x !== g)
        : prev.length < MAX_GOALS
          ? [...prev, g]
          : prev,
    );

  const handleBack = () => {
    if (router.canGoBack()) router.back();
  };
  const handleSkip = () => router.push('/onboarding/interests');

  const handleContinue = async () => {
    const payload: Record<string, unknown> = {
      role: 'professional',
      jobTitle: jobTitle.trim(),
      industry,
      experienceLevel,
      employmentType,
      careerGoals: goals,
    };
    try {
      setSubmitting(true);
      await submitRole(payload);
      goToRole(nextRole('professional'));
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
              <Text variant="title">Tell us about your work</Text>
              <Text variant="caption" color="textMuted">
                Help us personalize your feed.
              </Text>
            </Box>

            <Box gap={5}>
              <TextField
                label="Job title"
                placeholder="Product Manager"
                value={jobTitle}
                onChangeText={setJobTitle}
                size={3}
              />
              <Select
                label="Industry"
                options={INDUSTRIES}
                value={industry}
                onValueChange={setIndustry}
                placeholder="Select"
                size={3}
              />
              <Box flexDirection="row" gap={3}>
                <Box flex={1}>
                  <Select
                    label="Experience"
                    options={EXPERIENCE}
                    value={experienceLevel}
                    onValueChange={setExperienceLevel}
                    placeholder="Select"
                    size={3}
                  />
                </Box>
                <Box flex={1}>
                  <Select
                    label="Type"
                    options={EMPLOYMENT}
                    value={employmentType}
                    onValueChange={setEmploymentType}
                    placeholder="Select"
                    size={3}
                  />
                </Box>
              </Box>

              <Box gap={2}>
                <Text variant="bodyStrong">Career goals</Text>
                <Box flexDirection="row" flexWrap="wrap" gap={2}>
                  {CAREER_GOALS.map((g) => (
                    <Tag key={g} selected={goals.includes(g)} onPress={() => toggleGoal(g)}>
                      {g.replace('-', ' ')}
                    </Tag>
                  ))}
                </Box>
              </Box>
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
