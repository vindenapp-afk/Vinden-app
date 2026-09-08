/**
 * Onboarding — Step 4 (non-students): Join communities. Figma frame 3778:2905.
 * List of community cards to join → POST /onboarding/communities → complete → home.
 * Per api_guide/stage-2.md. Mock community list (recommended list would come from the
 * Communities module — out of scope). No selection → submitting [] just advances.
 */
import React, { useState } from 'react';
import { Alert, Pressable, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { Box, Text, Button, Icon } from '@hatch/ui';
import { StepProgress } from '@/components/onboarding/StepProgress';
import { CommunityCard, type Community } from '@/components/onboarding/CommunityCard';
import { useOnboarding } from '@/components/onboarding/OnboardingContext';

const COMMUNITIES: Community[] = [
  {
    id: 'a0000000-0000-4000-8000-000000000001',
    name: 'Founders Club',
    emoji: '🚀',
    description:
      'For startup founders, co-founders, and aspiring entrepreneurs to discuss fundraising, scaling, and product-market fit.',
    members: '268.7K',
    posts: '16.2K',
    tags: ['Startups', 'Social', 'Career'],
    joinText: 'Join Alicia, Marcus and 2K more',
  },
  {
    id: 'a0000000-0000-4000-8000-000000000002',
    name: 'Design Guild',
    emoji: '🎨',
    description:
      'A home for product designers, UX researchers, and creatives sharing work, critique, and inspiration.',
    members: '142.3K',
    posts: '9.8K',
    tags: ['Design', 'UX', 'Art'],
    joinText: 'Join Priya, Sam and 1K more',
  },
  {
    id: 'a0000000-0000-4000-8000-000000000003',
    name: 'Dev Circle',
    emoji: '💻',
    description: 'Engineers talking architecture, open source, and career growth across the stack.',
    members: '312.0K',
    posts: '24.1K',
    tags: ['Web Dev', 'Open Source', 'AI'],
    joinText: 'Join Chen, Ada and 3K more',
  },
  {
    id: 'a0000000-0000-4000-8000-000000000004',
    name: 'Product Lab',
    emoji: '📦',
    description: 'PMs and product leaders on discovery, roadmaps, and shipping things people love.',
    members: '98.5K',
    posts: '6.4K',
    tags: ['Product', 'Leadership'],
    joinText: 'Join Jordan, Lee and 900 more',
  },
  {
    id: 'a0000000-0000-4000-8000-000000000005',
    name: 'Freelance Hub',
    emoji: '🧰',
    description: 'Independent professionals sharing clients, rates, and the freelance life.',
    members: '77.2K',
    posts: '5.1K',
    tags: ['Freelancing', 'Career'],
    joinText: 'Join Maya, Ravi and 700 more',
  },
  {
    id: 'a0000000-0000-4000-8000-000000000006',
    name: 'Finance Floor',
    emoji: '📈',
    description: 'Investing, markets, and personal finance — from beginners to pros.',
    members: '184.9K',
    posts: '11.7K',
    tags: ['Finance', 'Investing', 'Crypto'],
    joinText: 'Join Noor, Omar and 2K more',
  },
];

export default function OnboardingCommunitiesScreen() {
  const { submitCommunities } = useOnboarding();
  const [joined, setJoined] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);

  const toggle = (id: string) =>
    setJoined((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));

  const handleBack = () => {
    if (router.canGoBack()) router.back();
  };

  const finish = async (ids: string[]) => {
    try {
      setSubmitting(true);
      await submitCommunities(ids);
      router.push('/onboarding/complete');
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
            <Text variant="title">Join Communities</Text>
          </Box>
          <Button
            variant="soft"
            color="accent"
            size={1}
            loading={submitting}
            onPress={() => finish([])}
          >
            Skip
          </Button>
        </Box>

        <StepProgress totalSteps={5} currentStep={5} />

        <ScrollView style={{ flex: 1 }} showsVerticalScrollIndicator={false}>
          <Box padding={4} gap={4}>
            {COMMUNITIES.map((c) => (
              <CommunityCard
                key={c.id}
                community={c}
                joined={joined.includes(c.id)}
                onToggle={() => toggle(c.id)}
              />
            ))}
          </Box>
        </ScrollView>

        <Box paddingHorizontal={4} paddingVertical={3}>
          <Button
            variant="solid"
            color="accent"
            size={3}
            loading={submitting}
            onPress={() => finish(joined)}
          >
            {joined.length > 0 ? `Continue with ${joined.length}` : 'Continue'}
          </Button>
        </Box>
      </SafeAreaView>
    </Box>
  );
}
