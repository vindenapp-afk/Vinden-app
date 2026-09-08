/**
 * TableCell — a single cell within a Table row. Mirrors the Hatch (Radix
 * Themes) _table-cell model (node 1050:84861, tokens confirmed). Practical
 * subset: `type` variants (badge/switch/button/slider/text-field/code) are
 * not separately modeled here — a TableCell just renders its children;
 * compose a Badge/Switch/etc. as the child when needed.
 * Spec: specs/atoms/table-cell.md
 */
import React from 'react';
import { Box } from './Box';
import { Text } from './Text';

type Size = 1 | 2 | 3;
type Justify = 'start' | 'center' | 'end';

export type TableCellProps = {
  children: React.ReactNode;
  size?: Size;
  justify?: Justify;
  header?: boolean;
};

const PADDING: Record<Size, 2 | 3 | 4> = { 1: 2, 2: 3, 3: 4 };
const MIN_HEIGHT: Record<Size, number> = { 1: 36, 2: 44, 3: 56 };
const ALIGN: Record<Justify, 'flex-start' | 'center' | 'flex-end'> = { start: 'flex-start', center: 'center', end: 'flex-end' };

export function TableCell({ children, size = 2, justify = 'start', header = false }: TableCellProps) {
  return (
    <Box
      flex={1}
      minHeight={MIN_HEIGHT[size]}
      paddingHorizontal={PADDING[size]}
      justifyContent="center"
      alignItems={ALIGN[justify]}
      borderBottomWidth={1}
      borderColor="border"
    >
      {typeof children === 'string' ? (
        <Text variant={header ? 'label' : 'body'} color="text">{children}</Text>
      ) : children}
    </Box>
  );
}

export default TableCell;
