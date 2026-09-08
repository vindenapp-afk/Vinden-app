/**
 * Table / TableRow — a bordered table wrapper and row. Practical subset:
 * semantic table primitives (like Radix's own Table), not a data-grid —
 * no sorting/virtualization/column-resize. Compose rows of `TableCell`.
 * For large datasets, wrap in a `ScrollArea` (horizontal) or `FlatList`.
 * Composed of: Box.
 * Spec: specs/components/table.md
 */
import React from 'react';
import { Box } from '../atoms/Box';

export type TableProps = { children: React.ReactNode };

export function Table({ children }: TableProps) {
  return (
    <Box borderWidth={1} borderColor="border" borderRadius={1} overflow="hidden">
      {children}
    </Box>
  );
}

export type TableRowProps = { children: React.ReactNode; header?: boolean };

export function TableRow({ children, header = false }: TableRowProps) {
  return (
    <Box flexDirection="row" backgroundColor={header ? 'surfaceHover' : 'surface'}>
      {children}
    </Box>
  );
}

export default Table;
