/**
 * AlertDialog — a Dialog specialized for destructive/blocking confirmations
 * (title + description + Cancel/Action buttons). Mirrors the Hatch (Radix
 * Themes) model. Composed of: Dialog, Text, Button.
 * Spec: specs/components/alert-dialog.md
 */
import React from 'react';
import { Box } from '../atoms/Box';
import { Text } from '../atoms/Text';
import { Button } from '../atoms/Button';
import { Dialog } from './Dialog';

export type AlertDialogProps = {
  visible: boolean;
  onRequestClose: () => void;
  title: string;
  description?: string;
  cancelLabel?: string;
  actionLabel: string;
  onCancel?: () => void;
  onAction: () => void;
  /** Renders the action button in error/danger color. */
  destructive?: boolean;
  size?: 3 | 4;
};

export function AlertDialog({
  visible, onRequestClose, title, description, cancelLabel = 'Cancel', actionLabel,
  onCancel, onAction, destructive = false, size = 3,
}: AlertDialogProps) {
  return (
    <Dialog visible={visible} onRequestClose={onRequestClose} size={size} accessibilityLabel={title}>
      <Box gap={4}>
        <Text variant="heading" style={{ fontWeight: '700' }}>{title}</Text>
        {description ? <Text variant="body" color="textMuted">{description}</Text> : null}
        <Box flexDirection="row" justifyContent="flex-end" gap={3}>
          <Button variant="soft" color="neutral" onPress={onCancel ?? onRequestClose}>{cancelLabel}</Button>
          <Button color={destructive ? 'error' : 'accent'} onPress={onAction}>{actionLabel}</Button>
        </Box>
      </Box>
    </Dialog>
  );
}

export default AlertDialog;
