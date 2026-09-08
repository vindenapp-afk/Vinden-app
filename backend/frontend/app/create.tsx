/**
 * Create chooser — the "+ Add New" bottom sheet. Figma 5629:21730 (frame "Option" 5627:23027,
 * "Frame 247" 5627:23030). Six create options over a dimmed, blurred Home: New Post (primary),
 * Add Work, Write a Blog, Add Podcast, Host Event, Launch Product.
 * Wired: New Post → /compose, Write a Blog → /blog. The rest live in other product sections /
 * a future release (per Figma annotations), so they surface a "coming soon" notice for now.
 * NOTE: Figma uses a single duotone briefcase placeholder for options 2–6; here each option
 * carries a meaningful DS icon instead of five identical placeholders.
 */
import React from 'react';
import { Alert, Pressable } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { Box, Button, Icon } from '@hatch/ui';
import type { ComponentProps } from 'react';

type IconName = ComponentProps<typeof Icon>['name'];

type Option = {
  label: string;
  icon: IconName;
  primary?: boolean;
  onPress: () => void;
};

export default function CreateScreen() {
  const soon = (what: string) => {
    router.back();
    setTimeout(() => Alert.alert(what, 'Coming soon.'), 200);
  };
  const go = (path: '/compose' | '/blog' | '/work/new' | '/event/new') => {
    router.back();
    setTimeout(() => router.push(path), 200);
  };

  const options: Option[] = [
    { label: 'New Post', icon: 'plus', primary: true, onPress: () => go('/compose') },
    { label: 'Add Work', icon: 'bookmark', onPress: () => go('/work/new') },
    { label: 'Write a Blog', icon: 'edit', onPress: () => go('/blog') },
    { label: 'Add Podcast', icon: 'mic', onPress: () => soon('Add Podcast') },
    { label: 'Host Event', icon: 'calendar', onPress: () => go('/event/new') },
    { label: 'Launch Product', icon: 'send', onPress: () => soon('Launch Product') },
  ];

  return (
    <Box flex={1} justifyContent="flex-end" style={{ backgroundColor: 'rgba(0,0,0,0.4)' }}>
      {/* Backdrop — tap to dismiss */}
      <Pressable
        onPress={() => router.back()}
        accessibilityRole="button"
        accessibilityLabel="Dismiss"
        style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}
      />

      {/* Sheet */}
      <Box
        backgroundColor="bg"
        borderTopLeftRadius={6}
        borderTopRightRadius={6}
        style={{
          shadowColor: '#000',
          shadowOpacity: 0.15,
          shadowRadius: 24,
          shadowOffset: { width: 0, height: -4 },
          elevation: 12,
        }}
      >
        <SafeAreaView edges={['bottom']}>
          <Box alignItems="center" paddingTop={3} paddingBottom={2}>
            <Box width={40} height={5} borderRadius="full" backgroundColor="surfaceActive" />
          </Box>
          <Box padding={4} gap={4} alignItems="center">
            {options.map((opt) => (
              <Button
                key={opt.label}
                variant={opt.primary ? 'solid' : 'soft'}
                color="accent"
                size={2}
                leading={
                  <Icon name={opt.icon} size="sm" color={opt.primary ? 'onAccent' : 'accent'} />
                }
                onPress={opt.onPress}
              >
                {opt.label}
              </Button>
            ))}
          </Box>
        </SafeAreaView>
      </Box>
    </Box>
  );
}
