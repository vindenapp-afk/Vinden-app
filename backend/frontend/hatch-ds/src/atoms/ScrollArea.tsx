/**
 * ScrollArea — a scrollable region. Mirrors the Hatch (Radix Themes) Scroll
 * Area model's `scrollbars` prop, but delegates actual scrollbar rendering
 * to the OS (React Native's native scroll indicators) rather than a custom
 * JS-driven overlay matching Figma's exact translucent thumb/track colors.
 * This is a deliberate practical-subset call, not a shortcut: RN has no
 * public hook to restyle scroll indicators, and native indicators are
 * already familiar, expected mobile UX — a fully custom overlay scrollbar
 * would be a disproportionate undertaking for the visual gain.
 * Spec: specs/atoms/scroll-area.md
 */
import React from 'react';
import { ScrollView, ScrollViewProps } from 'react-native';

export type ScrollAreaProps = ScrollViewProps & {
  scrollbars?: 'vertical' | 'horizontal' | 'both';
};

export function ScrollArea({ scrollbars = 'both', horizontal, children, ...rest }: ScrollAreaProps) {
  return (
    <ScrollView
      horizontal={horizontal ?? scrollbars === 'horizontal'}
      showsVerticalScrollIndicator={scrollbars !== 'horizontal'}
      showsHorizontalScrollIndicator={scrollbars !== 'vertical'}
      {...rest}
    >
      {children}
    </ScrollView>
  );
}

export default ScrollArea;
