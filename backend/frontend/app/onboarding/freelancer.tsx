/**
 * Onboarding — role detail: Freelancer. Figma frame 6830:2949 (section "Freelancer").
 * Submits POST /onboarding/role (role=freelancer) then advances to interests.
 * DS-composed. "Current status" (RadioGroup) and "Project preferences" (Tags) are UI-only
 * (no API fields) — collected for UX, NOT sent. Flagged.
 */
import React, { useState } from 'react';
import { Alert, Pressable, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { Box, Text, Button, Icon, TextField, Select, RadioGroup, Tag } from '@hatch/ui';
import { StepProgress } from '@/components/onboarding/StepProgress';
import { useOnboarding } from '@/components/onboarding/OnboardingContext';
import { goToRole } from '@/components/onboarding/roleNav';

const opt = (arr: string[]) => arr.map((v) => ({ value: v, label: v }));
const CATEGORIES = opt(['Design', 'Development', 'Writing', 'Marketing', 'Consulting', 'Other']);
const FREELANCE_TYPES = [
  { value: 'full_time', label: 'Full-time' },
  { value: 'part_time', label: 'Part-time' },
  { value: 'project', label: 'Project-based' },
  { value: 'hourly', label: 'Hourly' },
];
const RATES = ['10', '20', '30', '50', '75', '100', '150', '200'].map((v) => ({
  value: v,
  label: `$${v}`,
}));
const STATUS = [
  { value: 'available', label: 'Available now' },
  { value: 'busy', label: 'Busy' },
  { value: 'open', label: 'Open to offers' },
];
const PREFERENCES = ['Remote', 'On-site', 'Hybrid'];

export default function OnboardingFreelancerScreen() {
  const { submitRole, nextRole } = useOnboarding();
  const [primarySkill, setPrimarySkill] = useState('');
  const [category, setCategory] = useState('');
  const [freelanceType, setFreelanceType] = useState('');
  const [minRate, setMinRate] = useState('');
  const [maxRate, setMaxRate] = useState('');
  const [portfolioUrl, setPortfolioUrl] = useState('');
  const [status, setStatus] = useState('available');
  const [prefs, setPrefs] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);

  const canContinue = !!(primarySkill.trim() && category && freelanceType);

  const togglePref = (p: string) =>
    setPrefs((prev) => (prev.includes(p) ? prev.filter((x) => x !== p) : [...prev, p]));

  const handleBack = () => {
    if (router.canGoBack()) router.back();
  };
  const handleSkip = () => router.push('/onboarding/interests');

  const handleContinue = async () => {
    const payload: Record<string, unknown> = {
      role: 'freelancer',
      primarySkill: primarySkill.trim(),
      category,
      freelanceType,
    };
    if (minRate) payload.minRate = Number(minRate);
    if (maxRate) payload.maxRate = Number(maxRate);
    if (portfolioUrl.trim()) payload.portfolioUrl = portfolioUrl.trim();
    try {
      setSubmitting(true);
      await submitRole(payload);
      goToRole(nextRole('freelancer'));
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
                Showcase your skills &amp; services to get the best matches.
              </Text>
            </Box>

            <Box gap={5}>
              <TextField
                label="Primary skill"
                placeholder="UI Design"
                value={primarySkill}
                onChangeText={setPrimarySkill}
                size={3}
              />
              <Select
                label="Freelance category"
                options={CATEGORIES}
                value={category}
                onValueChange={setCategory}
                placeholder="Select"
                size={3}
              />
              <Select
                label="Freelance type"
                options={FREELANCE_TYPES}
                value={freelanceType}
                onValueChange={setFreelanceType}
                placeholder="Select"
                size={3}
              />
              <Box flexDirection="row" gap={3}>
                <Box flex={1}>
                  <Select
                    label="Rate range (Min)"
                    options={RATES}
                    value={minRate}
                    onValueChange={setMinRate}
                    placeholder="Min"
                    size={3}
                  />
                </Box>
                <Box flex={1}>
                  <Select
                    label="Rate range (Max)"
                    options={RATES}
                    value={maxRate}
                    onValueChange={setMaxRate}
                    placeholder="Max"
                    size={3}
                  />
                </Box>
              </Box>
              <TextField
                label="Portfolio"
                placeholder="https://…"
                value={portfolioUrl}
                onChangeText={setPortfolioUrl}
                keyboardType="url"
                autoCapitalize="none"
                autoCorrect={false}
                size={3}
              />

              <Box gap={2}>
                <Text variant="bodyStrong">Current status</Text>
                <RadioGroup options={STATUS} value={status} onChange={setStatus} />
              </Box>

              <Box gap={2}>
                <Text variant="bodyStrong">Project preferences</Text>
                <Box flexDirection="row" flexWrap="wrap" gap={2}>
                  {PREFERENCES.map((p) => (
                    <Tag key={p} selected={prefs.includes(p)} onPress={() => togglePref(p)}>
                      {p}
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
