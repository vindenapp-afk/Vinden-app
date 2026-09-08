/**
 * Onboarding — Step 4: Interests. Figma frame 6831:1117 (shared across role sections).
 * Multi-select topic tags (≥3 required unless skipped) → POST /onboarding/interests,
 * then POST /onboarding/complete → home. Per api_guide/stage-2.md.
 *
 * Note: the communities step (non-students) is skipped in the UI for now — flagged.
 */
import React, { useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { Box, Text, Button, Icon, TextField, Tag } from '@hatch/ui';
import { StepProgress } from '@/components/onboarding/StepProgress';
import { useOnboarding } from '@/components/onboarding/OnboardingContext';

const TOPICS = [
  'Product',
  'Startups',
  'AI',
  'Machine Learning',
  'Web Dev',
  'Mobile Dev',
  'Design',
  'UX',
  'Marketing',
  'Sales',
  'Finance',
  'Crypto',
  'Data Science',
  'DevOps',
  'Cloud',
  'Security',
  'Leadership',
  'Career',
  'Remote Work',
  'Freelancing',
  'Investing',
  'Health',
  'Fitness',
  'Books',
  'Music',
  'Gaming',
  'Travel',
  'Photography',
  'Writing',
  'Podcasts',
  'Networking',
  'Mentorship',
  'Open Source',
];
const MIN_TOPICS = 3;

export default function OnboardingInterestsScreen() {
  const { submitInterests } = useOnboarding();
  const [selected, setSelected] = useState<string[]>([]);
  const [query, setQuery] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const visible = useMemo(
    () => TOPICS.filter((t) => t.toLowerCase().includes(query.trim().toLowerCase())),
    [query],
  );

  const toggle = (t: string) =>
    setSelected((prev) => (prev.includes(t) ? prev.filter((x) => x !== t) : [...prev, t]));

  const canContinue = selected.length >= MIN_TOPICS;

  const handleBack = () => {
    if (router.canGoBack()) router.back();
  };

  const finish = async (topics: string[], skipped: boolean) => {
    try {
      setSubmitting(true);
      const res = await submitInterests(topics, skipped);
      // nextStep 4 → communities (non-students); 5/'done' → the final "all set" screen
      // (students skip communities). complete() is fired from that screen.
      if (res?.nextStep === 4) {
        router.push('/onboarding/communities');
      } else {
        router.push('/onboarding/complete');
      }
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
            <Text variant="title">Select Your Interests</Text>
          </Box>
          <Button
            variant="soft"
            color="accent"
            size={1}
            loading={submitting}
            onPress={() => finish([], true)}
          >
            Skip
          </Button>
        </Box>

        <StepProgress totalSteps={5} currentStep={4} />

        <Box flex={1} paddingHorizontal={4} paddingTop={4} paddingBottom={4} gap={4}>
          <Box gap={1}>
            <Text variant="title">Choose Your Interests</Text>
            <Text variant="caption" color="textMuted">
              Select at least 3 topics to personalize your feed.
            </Text>
          </Box>

          <TextField
            placeholder="Search"
            value={query}
            onChangeText={setQuery}
            accessibilityLabel="Search topics"
            size={3}
          />

          <ScrollView
            style={{ flex: 1 }}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
            <Box flexDirection="row" flexWrap="wrap" gap={2}>
              {visible.map((t) => (
                <Tag key={t} selected={selected.includes(t)} onPress={() => toggle(t)}>
                  {t}
                </Tag>
              ))}
            </Box>
          </ScrollView>

          <Button
            variant={canContinue ? 'solid' : 'soft'}
            color={canContinue ? 'accent' : 'neutral'}
            size={3}
            loading={submitting}
            disabled={!canContinue}
            onPress={() => finish(selected, false)}
          >
            {selected.length >= MIN_TOPICS
              ? 'Continue'
              : `Select ${MIN_TOPICS - selected.length} more`}
          </Button>
        </Box>
      </SafeAreaView>
    </Box>
  );
}
