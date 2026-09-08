/**
 * Hatch brand mark, exported from Figma (the "Obsidian" egg on a white rounded card).
 * Shown centered at the top of the auth & onboarding screens per the Figma designs.
 */
import React from 'react';
import { Image } from 'react-native';

export function HatchLogo({ size = 48 }: { size?: number }) {
  return (
    <Image
      source={require('../../assets/images/hatch-logo.png')}
      style={{ width: size, height: size }}
      resizeMode="contain"
      accessibilityLabel="Hatch"
    />
  );
}
