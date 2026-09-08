/**
 * AvatarGrid — the preset-avatar picker grid (Figma 6853:2858: 6 columns, ~24 circles).
 *
 * PHASE 1: renders selectable placeholder circles. The real preset artwork (~200 Figma
 * assets) is intentionally NOT scraped — it should arrive as a proper bundled asset pack.
 * Until then, selecting a preset is a visual choice only and does NOT set a real avatarUrl
 * (only "Upload from device" persists an avatar). See PROJECT-LOG + SCREEN-VERIFICATION-CHECKLIST.
 */
import React from 'react';
import { Pressable } from 'react-native';
import { Box } from '@hatch/ui';

export type AvatarGridProps = {
  count?: number;
  selectedIndex: number | null;
  onSelect: (index: number) => void;
};

const CELL = 51; // Figma cell 50.83

export function AvatarGrid({ count = 24, selectedIndex, onSelect }: AvatarGridProps) {
  return (
    <Box flexDirection="row" flexWrap="wrap" gap={2}>
      {Array.from({ length: count }, (_, i) => {
        const selected = i === selectedIndex;
        return (
          <Pressable
            key={i}
            onPress={() => onSelect(i)}
            accessibilityRole="button"
            accessibilityLabel={`Preset avatar ${i + 1}`}
            accessibilityState={{ selected }}
          >
            <Box
              width={CELL}
              height={CELL}
              borderRadius="full"
              backgroundColor="surfaceActive"
              borderWidth={2}
              borderColor={selected ? 'accent' : 'surfaceActive'}
            />
          </Pressable>
        );
      })}
    </Box>
  );
}

export default AvatarGrid;
