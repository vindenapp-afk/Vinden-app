/**
 * Progress — determinate/indeterminate bar, mirrors the Hatch (Radix Themes)
 * model. size 1/2/3 (track heights 4/6/8). Track = accentSubtle, fill = accent
 * (Figma: track Product/3, fill Product/9 — same pair as our semantic tokens).
 * Spec: specs/atoms/progress.md
 */
import React, { useEffect, useRef } from 'react';
import { Animated } from 'react-native';
import { useTheme } from '@shopify/restyle';
import { Theme } from '../theme/theme';
import { Box } from './Box';

type Size = 1 | 2 | 3;

export type ProgressProps = {
  /** 0-100. Ignored when `indeterminate` is true. */
  value?: number;
  size?: Size;
  indeterminate?: boolean;
  accessibilityLabel?: string;
};

const HEIGHT: Record<Size, number> = { 1: 4, 2: 6, 3: 8 };
const INDETERMINATE_DURATION = 1200;

export function Progress({ value = 0, size = 2, indeterminate = false, accessibilityLabel }: ProgressProps) {
  const theme = useTheme<Theme>();
  const height = HEIGHT[size];
  const anim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!indeterminate) return;
    const loop = Animated.loop(
      Animated.timing(anim, { toValue: 1, duration: INDETERMINATE_DURATION, useNativeDriver: true })
    );
    loop.start();
    return () => loop.stop();
  }, [indeterminate, anim]);

  const translateX = anim.interpolate({ inputRange: [0, 1], outputRange: ['-40%', '140%'] });
  const clamped = Math.max(0, Math.min(100, value));

  return (
    <Box
      height={height}
      borderRadius="full"
      backgroundColor="accentSubtle"
      overflow="hidden"
      accessibilityRole="progressbar"
      accessibilityLabel={accessibilityLabel}
      accessibilityValue={indeterminate ? undefined : { min: 0, max: 100, now: clamped }}
    >
      {indeterminate ? (
        <Animated.View
          style={{
            width: '40%',
            height: '100%',
            borderRadius: theme.borderRadii.full,
            backgroundColor: theme.colors.accent,
            transform: [{ translateX }],
          }}
        />
      ) : (
        <Box width={`${clamped}%`} height="100%" borderRadius="full" backgroundColor="accent" />
      )}
    </Box>
  );
}

export default Progress;
