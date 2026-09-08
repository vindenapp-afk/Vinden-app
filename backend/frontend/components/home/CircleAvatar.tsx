/**
 * CircleAvatar — an avatar at an EXACT pixel size with an optional online dot.
 * The DS `Avatar` only offers sm/md/lg (32/40/56); the Home design uses 28 and 64, and the
 * DS Avatar's sizing is itself flagged as placeholder (HANDOVER §7.5) — so we compose the
 * circle directly (Box + Image/initials) to match Figma exactly. Image is a placeholder.
 */
import React, { useState } from 'react';
import { Image } from 'react-native';
import { Box, Text } from '@hatch/ui';

function initials(name?: string) {
  if (!name) return '?';
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join('');
}

export function CircleAvatar({
  size,
  name,
  uri,
  online = false,
}: {
  size: number;
  name?: string;
  uri?: string;
  online?: boolean;
}) {
  const [failed, setFailed] = useState(false);
  const show = uri && !failed;
  const dot = Math.max(8, Math.round(size * 0.22));
  return (
    <Box>
      <Box
        width={size}
        height={size}
        borderRadius="full"
        backgroundColor="surfaceActive"
        alignItems="center"
        justifyContent="center"
        overflow="hidden"
        accessibilityRole="image"
        accessibilityLabel={name ? `${name} avatar` : 'avatar'}
      >
        {show ? (
          <Image
            source={{ uri }}
            onError={() => setFailed(true)}
            style={{ width: size, height: size }}
          />
        ) : (
          <Text variant={size <= 36 ? 'caption' : 'bodyStrong'} color="textMuted">
            {initials(name)}
          </Text>
        )}
      </Box>
      {online ? (
        <Box
          position="absolute"
          bottom={0}
          right={0}
          width={dot}
          height={dot}
          borderRadius="full"
          backgroundColor="success"
          borderWidth={2}
          borderColor="bg"
        />
      ) : null}
    </Box>
  );
}

export default CircleAvatar;
