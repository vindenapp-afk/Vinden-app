/**
 * Spinner — loading indicator, mirrors the Hatch (Radix Themes) model in
 * spirit (accent on a subtle ring). Practical subset: a rotating ring rather
 * than the 8-blade Radix design (deferred — needs SVG/Skia for exact parity).
 * size 1/2/3 → 12/16/20px diameter.
 * Spec: specs/atoms/spinner.md
 */
import React, { useEffect, useRef } from 'react';
import { Animated, Easing } from 'react-native';
import { useTheme } from '@shopify/restyle';
import { Theme } from '../theme/theme';

type Size = 1 | 2 | 3;

export type SpinnerProps = {
  size?: Size;
  accessibilityLabel?: string;
};

const DIAMETER: Record<Size, number> = { 1: 12, 2: 16, 3: 20 };
const ROTATION_DURATION = 800;

export function Spinner({ size = 2, accessibilityLabel = 'Loading' }: SpinnerProps) {
  const theme = useTheme<Theme>();
  const diameter = DIAMETER[size];
  const anim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.timing(anim, { toValue: 1, duration: ROTATION_DURATION, easing: Easing.linear, useNativeDriver: true })
    );
    loop.start();
    return () => loop.stop();
  }, [anim]);

  const rotate = anim.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });

  return (
    <Animated.View
      accessibilityRole="progressbar"
      accessibilityLabel={accessibilityLabel}
      style={{
        width: diameter,
        height: diameter,
        borderRadius: diameter / 2,
        borderWidth: Math.max(2, diameter / 8),
        borderColor: theme.colors.accentSubtle,
        borderTopColor: theme.colors.accent,
        transform: [{ rotate }],
      }}
    />
  );
}

export default Spinner;
