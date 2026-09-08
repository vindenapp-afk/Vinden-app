/**
 * Internal shared positioning + backdrop logic for floating panels (Popover,
 * HoverCard, DropdownMenu, ContextMenu). Not part of the public API — each
 * public component wraps this with its own trigger gesture and panel styling.
 * Positioning: measures the trigger on open, anchors the panel below it,
 * left-aligned. Right-edge clamping is deferred (practical subset).
 *
 * The gesture handler is merged directly onto the trigger element via
 * cloneElement rather than wrapping it in a new Pressable — the trigger is
 * always itself a Pressable-based component (Button, Card…), and nesting
 * Pressables causes the inner one to swallow the touch before the outer
 * handler fires.
 */
import React, { useRef, useState } from 'react';
import { View, Modal, Pressable, StyleSheet } from 'react-native';

type Anchor = { x: number; y: number; width: number; height: number };

export type FloatingPanelProps = {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- cloneElement injects onPress/onLongPress onto an arbitrary trigger element
  trigger: React.ReactElement<any>;
  triggerGesture: 'press' | 'longPress';
  visible: boolean;
  onOpenChange: (visible: boolean) => void;
  children: React.ReactNode;
};

export function FloatingPanel({ trigger, triggerGesture, visible, onOpenChange, children }: FloatingPanelProps) {
  const anchorRef = useRef<View>(null);
  const [anchor, setAnchor] = useState<Anchor | null>(null);

  const open = () => {
    anchorRef.current?.measureInWindow((x, y, width, height) => {
      setAnchor({ x, y, width, height });
      onOpenChange(true);
    });
  };

  const triggerProps = trigger.props as { onPress?: (...a: unknown[]) => void; onLongPress?: (...a: unknown[]) => void };
  const mergedTrigger = React.cloneElement(
    trigger,
    triggerGesture === 'longPress'
      ? { onLongPress: (...args: unknown[]) => { triggerProps.onLongPress?.(...args); open(); } }
      : { onPress: (...args: unknown[]) => { triggerProps.onPress?.(...args); open(); } }
  );

  return (
    <>
      <View ref={anchorRef} collapsable={false}>
        {mergedTrigger}
      </View>
      <Modal transparent visible={visible} animationType="fade" onRequestClose={() => onOpenChange(false)}>
        <Pressable style={StyleSheet.absoluteFill} onPress={() => onOpenChange(false)} />
        {anchor ? (
          <View style={{ position: 'absolute', top: anchor.y + anchor.height + 4, left: anchor.x }}>
            <Pressable onPress={() => {}}>{children}</Pressable>
          </View>
        ) : null}
      </Modal>
    </>
  );
}

export default FloatingPanel;
