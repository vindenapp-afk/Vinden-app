/**
 * Onboarding — Step 2: "Add your profile picture". Figma frame 6853:2244.
 * Composed from DS atoms only. Fires the single PUT /onboarding/profile-base
 * (name from step 1 + optional avatar) on Continue, per api_guide/stage-2.md.
 *
 * Avatar sourcing (phase 1):
 *  - "Upload from device" → media flow (presign → S3 → complete) → real cdnUrl. WIRED.
 *  - Preset grid → visual-only selection for now; real preset artwork pending an asset pack.
 * Avatar is optional in the contract, so onboarding never blocks on it.
 *
 * NOTE: the upload path is not yet runtime-verified (app can't boot here without a Clerk
 * key; image picking needs a device). Submit + navigation likewise await a live run.
 */
import React, { useState } from 'react';
import { Alert, Image, Pressable, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { Box, Text, Button, Icon } from '@hatch/ui';
import { StepProgress } from '@/components/onboarding/StepProgress';
import { AvatarGrid } from '@/components/onboarding/AvatarGrid';
import { useOnboarding } from '@/components/onboarding/OnboardingContext';

const AVATAR_MAX_BYTES = 5_000_000; // per api_guide media caps (avatar = 5 MB)

export default function OnboardingAvatarScreen() {
  const { avatarUrl, uploadAvatar, submitProfileBase } = useOnboarding();
  const [selectedPreset, setSelectedPreset] = useState<number | null>(null);
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const handleBack = () => {
    if (router.canGoBack()) router.back();
  };

  const handleUpload = async () => {
    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        Alert.alert('Permission needed', 'Allow photo access to upload an avatar.');
        return;
      }
      const res = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 0.6,
      });
      if (res.canceled) return;
      const asset = res.assets[0];
      if (!asset.fileSize) {
        Alert.alert('Upload failed', 'Could not read the image size. Please try another photo.');
        return;
      }
      if (asset.fileSize > AVATAR_MAX_BYTES) {
        Alert.alert('Image too large', 'Please choose an avatar under 5 MB.');
        return;
      }
      setUploading(true);
      setSelectedPreset(null);
      await uploadAvatar({ uri: asset.uri, mimeType: asset.mimeType, fileSize: asset.fileSize });
    } catch (e) {
      Alert.alert('Upload failed', e instanceof Error ? e.message : 'Please try again.');
    } finally {
      setUploading(false);
    }
  };

  const handleContinue = async () => {
    try {
      setSubmitting(true);
      await submitProfileBase();
      // Advance to the role step (step 2, api_guide/stage-2.md).
      router.push('/onboarding/role');
    } catch (e) {
      Alert.alert('Something went wrong', e instanceof Error ? e.message : 'Please try again.');
    } finally {
      setSubmitting(false);
    }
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
          <Text variant="title">Add your profile picture</Text>
        </Box>

        {/* Step progress — step 2 of 5 */}
        <StepProgress totalSteps={5} currentStep={2} />

        <ScrollView style={{ flex: 1 }} showsVerticalScrollIndicator={false}>
          <Box paddingHorizontal={4} paddingVertical={9} gap={6} alignItems="center">
            {/* Pick-avatar preview circle */}
            <Box
              width={120}
              height={120}
              borderRadius="full"
              borderWidth={2}
              borderColor="accent"
              backgroundColor="accentSubtle"
              alignItems="center"
              justifyContent="center"
              overflow="hidden"
            >
              {avatarUrl ? (
                <Image
                  source={{ uri: avatarUrl }}
                  style={{ width: '100%', height: '100%' }}
                  resizeMode="cover"
                />
              ) : (
                <Box alignItems="center" gap={1}>
                  <Icon name="camera" size="lg" color="accentText" />
                  <Text variant="caption" color="textSubtle">
                    Pick avatar
                  </Text>
                </Box>
              )}
            </Box>

            {/* Preset grid (phase 1: placeholders, visual selection only) */}
            <AvatarGrid selectedIndex={selectedPreset} onSelect={setSelectedPreset} />

            {/* Divider */}
            <Box flexDirection="row" alignItems="center" gap={2} width="100%">
              <Box flex={1} height={1} backgroundColor="surfaceActive" />
              <Text variant="caption" color="textSubtle">
                or upload your photo
              </Text>
              <Box flex={1} height={1} backgroundColor="surfaceActive" />
            </Box>

            {/* Upload from device */}
            <Box width="100%">
              <Button
                variant="surface"
                color="accent"
                size={3}
                loading={uploading}
                onPress={handleUpload}
                leading={<Icon name="upload" size="sm" color="accentText" />}
              >
                Upload from device
              </Button>
            </Box>

            {/* Continue — fires the single profile-base submit */}
            <Box width="100%">
              <Button
                variant="solid"
                color="accent"
                size={3}
                loading={submitting}
                onPress={handleContinue}
              >
                Continue
              </Button>
            </Box>
          </Box>
        </ScrollView>
      </SafeAreaView>
    </Box>
  );
}
