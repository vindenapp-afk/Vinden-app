/**
 * Onboarding — Step 3 (role detail): Student. Figma frame 6828:1533.
 * Collects student fields and submits the role: POST /onboarding/role (role=student),
 * per api_guide/stage-2.md. DS-composed only.
 *
 * Notes / deviations:
 *  - "College/University" has no matching API field — collected for UX but NOT sent (flagged).
 *  - eduLevel was shown as an empty bar in the frame; implemented as SegmentedControl per the API
 *    (Graduate/Undergraduate/High School). College variants require field/year/degree (API .refine).
 *  - Field/Year/Degree option lists are sample values (no live directory API).
 */
import React, { useState } from 'react';
import { Alert, Pressable, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { Box, Text, Button, Icon, TextField, Select, SegmentedControl } from '@hatch/ui';
import { StepProgress } from '@/components/onboarding/StepProgress';
import { useOnboarding } from '@/components/onboarding/OnboardingContext';
import { goToRole } from '@/components/onboarding/roleNav';

const EDU_LEVELS = [
  { value: 'Undergraduate', label: 'Undergraduate' },
  { value: 'Graduate', label: 'Graduate' },
  { value: 'High School', label: 'High School' },
];
const FIELDS = ['Computer Science', 'Business', 'Design', 'Engineering', 'Arts', 'Other'].map(
  (v) => ({ value: v, label: v }),
);
const YEARS = ['1', '2', '3', '4', '5+'].map((v) => ({ value: v, label: v }));
const DEGREES = ['B.Tech', 'B.Sc', 'B.A.', 'B.Com', 'M.Tech', 'MBA', 'Other'].map((v) => ({
  value: v,
  label: v,
}));

export default function OnboardingStudentScreen() {
  const { submitRole, nextRole } = useOnboarding();
  const [eduLevel, setEduLevel] = useState('Undergraduate');
  const [college, setCollege] = useState('');
  const [field, setField] = useState('');
  const [year, setYear] = useState('');
  const [degree, setDegree] = useState('');
  const [email, setEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // College variants (Graduate/Undergraduate) require field, year, degree (contract .refine).
  const collegeVariant = eduLevel === 'Graduate' || eduLevel === 'Undergraduate';
  const canContinue = collegeVariant ? !!(field && year && degree) : true;

  const handleBack = () => {
    if (router.canGoBack()) router.back();
  };

  const finish = async (payload: Record<string, unknown>) => {
    try {
      setSubmitting(true);
      await submitRole(payload);
      goToRole(nextRole('student'));
    } catch (e) {
      Alert.alert('Something went wrong', e instanceof Error ? e.message : 'Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleContinue = () => {
    const payload: Record<string, unknown> = { role: 'student', eduLevel };
    if (field) payload.field = field;
    if (year) payload.year = year;
    if (degree) payload.degree = degree;
    if (email.trim()) payload.collegeEmail = email.trim();
    finish(payload);
  };

  const handleSkip = () => finish({ role: 'student', eduLevel });

  return (
    <Box flex={1} backgroundColor="bg">
      <SafeAreaView style={{ flex: 1 }} edges={['top', 'bottom']}>
        {/* Header with Skip */}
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

        {/* Step progress — step 3 of 5 */}
        <StepProgress totalSteps={5} currentStep={3} />

        <ScrollView
          style={{ flex: 1 }}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          <Box padding={4} gap={6}>
            {/* Intro */}
            <Box gap={1}>
              <Text variant="title">Tell us about your studies</Text>
              <Text variant="caption" color="textMuted">
                This helps us connect you with peers and relevant career opportunities.
              </Text>
            </Box>

            {/* Education level */}
            <SegmentedControl
              options={EDU_LEVELS}
              value={eduLevel}
              onChange={setEduLevel}
              size={2}
            />

            {/* Fields */}
            <Box gap={5}>
              <TextField
                label="College/University"
                placeholder="Search"
                value={college}
                onChangeText={setCollege}
                size={3}
              />
              <Select
                label="Field of Study"
                options={FIELDS}
                value={field}
                onValueChange={setField}
                placeholder="Select field"
                size={3}
              />
              <Box flexDirection="row" gap={3}>
                <Box flex={1}>
                  <Select
                    label="Year"
                    options={YEARS}
                    value={year}
                    onValueChange={setYear}
                    placeholder="Select Year"
                    size={3}
                  />
                </Box>
                <Box flex={1}>
                  <Select
                    label="Degree"
                    options={DEGREES}
                    value={degree}
                    onValueChange={setDegree}
                    placeholder="Select degree"
                    size={3}
                  />
                </Box>
              </Box>
              <TextField
                label="College email address"
                placeholder="College mail address"
                value={email}
                onChangeText={setEmail}
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
                size={3}
              />
            </Box>

            {/* Continue */}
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
