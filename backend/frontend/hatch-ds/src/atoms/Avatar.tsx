/**
 * Avatar — user image with graceful fallback to initials when no/failed image.
 * Sizes map to the sizing tokens (sm 32 / md 40 / lg 56).
 * Spec: specs/atoms/avatar.md
 */
import React, { useState } from 'react';
import { Image } from 'react-native';
import { useTheme } from '@shopify/restyle';
import { Theme } from '../theme/theme';
import { Box } from './Box';
import { Text } from './Text';

type Size = 'sm' | 'md' | 'lg';
const DIAMETER: Record<Size, number> = { sm: 32, md: 40, lg: 56 };

export type AvatarProps = {
  uri?: string;
  name?: string;
  size?: Size;
};

function initials(name?: string) {
  if (!name) return '?';
  return name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase()).join('');
}

export function Avatar({ uri, name, size = 'md' }: AvatarProps) {
  const theme = useTheme<Theme>();
  const [failed, setFailed] = useState(false);
  const d = DIAMETER[size];
  const showImage = uri && !failed;

  return (
    <Box
      width={d}
      height={d}
      borderRadius="full"
      backgroundColor="surfaceActive"
      alignItems="center"
      justifyContent="center"
      overflow="hidden"
      accessibilityRole="image"
      accessibilityLabel={name ? `${name} avatar` : 'avatar'}
    >
      {showImage ? (
        <Image
          source={{ uri }}
          onError={() => setFailed(true)}
          style={{ width: d, height: d, borderRadius: theme.borderRadii.full }}
        />
      ) : (
        <Text variant={size === 'sm' ? 'caption' : 'label'} color="textMuted">
          {initials(name)}
        </Text>
      )}
    </Box>
  );
}

export default Avatar;
