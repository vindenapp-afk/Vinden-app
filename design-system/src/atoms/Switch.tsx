/**
 * Switch — on/off toggle, mirrors the Hatch (Radix Themes) model.
 * size 1/2/3 (28×20 / 35×20 / 42×24). Track: neutral when off, accent when on.
 * Spec: specs/atoms/switch.md
 */
import React, { useEffect, useRef } from 'react';
import { Animated, Pressable } from 'react-native';
import { useTheme } from '@shopify/restyle';
import { Theme } from '../theme/theme';

type Size = 1 | 2 | 3;

export type SwitchProps = {
  checked?: boolean;
  onValueChange?: (checked: boolean) => void;
  size?: Size;
  disabled?: boolean;
  accessibilityLabel: string;
};

const DIMS: Record<Size, { w: number; h: number }> = {
  1: { w: 28, h: 20 },
  2: { w: 35, h: 20 },
  3: { w: 42, h: 24 },
};

export function Switch({ checked = false, onValueChange, size = 2, disabled = false, accessibilityLabel }: SwitchProps) {
  const theme = useTheme<Theme>();
  const { w, h } = DIMS[size];
  const thumbSize = h - 4;
  const travel = w - h;
  const anim = useRef(new Animated.Value(checked ? 1 : 0)).current;

  useEffect(() => {
    Animated.timing(anim, {
      toValue: checked ? 1 : 0,
      duration: theme.motion.duration.fast,
      useNativeDriver: false,
    }).start();
  }, [checked, anim, theme.motion.duration.fast]);

  const trackColor = anim.interpolate({
    inputRange: [0, 1],
    outputRange: [theme.colors.border, theme.controlColors.accent.solid.bg],
  });
  const translateX = anim.interpolate({ inputRange: [0, 1], outputRange: [2, travel + 2] });

  return (
    <Pressable
      onPress={() => onValueChange?.(!checked)}
      disabled={disabled}
      hitSlop={8}
      accessibilityRole="switch"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ checked, disabled }}
    >
      <Animated.View
        style={{
          width: w,
          height: h,
          borderRadius: theme.borderRadii.full,
          backgroundColor: trackColor,
          justifyContent: 'center',
          opacity: disabled ? theme.opacity.disabled : 1,
        }}
      >
        <Animated.View
          style={{
            width: thumbSize,
            height: thumbSize,
            borderRadius: theme.borderRadii.full,
            backgroundColor: theme.colors.bg,
            transform: [{ translateX }],
            ...theme.shadows.sm,
          }}
        />
      </Animated.View>
    </Pressable>
  );
}

export default Switch;
