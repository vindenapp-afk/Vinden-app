/**
 * DataList — label/value list, mirrors the Hatch (Radix Themes) model.
 * size 1/2/3 × orientation (horizontal/vertical). Composed of: Box, Text.
 * Spec: specs/components/data-list.md
 */
import React from 'react';
import { Box } from '../atoms/Box';
import { Text } from '../atoms/Text';

type Size = 1 | 2 | 3;
type Orientation = 'horizontal' | 'vertical';

export type DataListItem = { label: string; value: string };

export type DataListProps = {
  items: DataListItem[];
  size?: Size;
  orientation?: Orientation;
};

const GAP: Record<Size, 2 | 3 | 4> = { 1: 2, 2: 3, 3: 4 };
const LABEL_VARIANT: Record<Size, 'caption' | 'label' | 'bodyStrong'> = { 1: 'caption', 2: 'label', 3: 'bodyStrong' };
const VALUE_VARIANT: Record<Size, 'caption' | 'body' | 'bodyStrong'> = { 1: 'caption', 2: 'body', 3: 'bodyStrong' };

export function DataList({ items, size = 2, orientation = 'horizontal' }: DataListProps) {
  const gap = GAP[size];
  return (
    <Box gap={gap}>
      {items.map((item) => (
        <Box
          key={item.label}
          flexDirection={orientation === 'horizontal' ? 'row' : 'column'}
          justifyContent={orientation === 'horizontal' ? 'space-between' : undefined}
          gap={orientation === 'vertical' ? 0.5 : 2}
        >
          <Text variant={LABEL_VARIANT[size]} color="textMuted">{item.label}</Text>
          <Text variant={VALUE_VARIANT[size]} color="text">{item.value}</Text>
        </Box>
      ))}
    </Box>
  );
}

export default DataList;
