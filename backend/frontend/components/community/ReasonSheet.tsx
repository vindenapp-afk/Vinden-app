/**
 * ReasonSheet — a bottom sheet with a titled reason dropdown + a coloured primary and Cancel.
 * Powers the community "Leave community" (Figma 5600:13643) and "Report an Issue" (5601:4831)
 * flows, which are identical apart from copy, options, and button colour.
 */
import React, { useState } from 'react';
import { Modal, Pressable, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Box, Text, Button, Icon } from '@hatch/ui';

export function ReasonSheet({
  visible,
  title,
  options,
  placeholder = 'Select a reason',
  confirmLabel,
  confirmColor = 'error',
  onConfirm,
  onClose,
}: {
  visible: boolean;
  title: string;
  options: string[];
  placeholder?: string;
  confirmLabel: string;
  confirmColor?: 'error' | 'accent';
  onConfirm: (reason: string) => Promise<void> | void;
  onClose: () => void;
}) {
  const [reason, setReason] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const close = () => {
    setReason(null);
    setOpen(false);
    onClose();
  };
  const confirm = async () => {
    if (!reason || busy) return;
    setBusy(true);
    try {
      await onConfirm(reason);
      setReason(null);
      setOpen(false);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={close}>
      <Box flex={1} justifyContent="flex-end" style={{ backgroundColor: 'rgba(0,0,0,0.4)' }}>
        <Pressable onPress={close} accessibilityRole="button" accessibilityLabel="Dismiss" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} />
        <Box backgroundColor="bg" borderTopLeftRadius={6} borderTopRightRadius={6}>
          <SafeAreaView edges={['bottom']}>
            <Box alignItems="center" paddingTop={3} paddingBottom={2}>
              <Box width={40} height={5} borderRadius="full" backgroundColor="surfaceActive" />
            </Box>
            <Box padding={4} gap={4}>
              <Text variant="bodyStrong">{title}</Text>

              {/* Reason dropdown */}
              <Box>
                <Pressable onPress={() => setOpen((o) => !o)} accessibilityRole="button" accessibilityLabel={reason ?? placeholder}>
                  <Box flexDirection="row" alignItems="center" justifyContent="space-between" height={44} paddingHorizontal={3} borderWidth={1} borderColor="border" borderRadius={2} backgroundColor="surface">
                    <Text variant="body" color={reason ? 'text' : 'textSubtle'}>{reason ?? placeholder}</Text>
                    <Icon name={open ? 'chevronUp' : 'chevronDown'} size="sm" color="textMuted" />
                  </Box>
                </Pressable>
                {open ? (
                  <Box marginTop={1} borderWidth={1} borderColor="border" borderRadius={2} backgroundColor="surface" overflow="hidden">
                    <ScrollView style={{ maxHeight: 240 }} keyboardShouldPersistTaps="handled">
                      {options.map((o) => (
                        <Pressable key={o} onPress={() => { setReason(o); setOpen(false); }} accessibilityRole="button" accessibilityState={{ selected: reason === o }}>
                          <Box flexDirection="row" alignItems="center" justifyContent="space-between" paddingHorizontal={3} paddingVertical={3} borderBottomWidth={1} borderColor="border">
                            <Text variant="body" color={reason === o ? 'accent' : 'text'}>{o}</Text>
                            {reason === o ? <Icon name="check" size="sm" color="accent" /> : null}
                          </Box>
                        </Pressable>
                      ))}
                    </ScrollView>
                  </Box>
                ) : null}
              </Box>

              {/* Actions */}
              <Box flexDirection="row" gap={2}>
                <Box flex={1}>
                  <Button variant="soft" color={confirmColor} size={3} disabled={!reason} loading={busy} onPress={confirm}>{confirmLabel}</Button>
                </Box>
                <Box flex={1}>
                  <Button variant="soft" color="neutral" size={3} onPress={close}>Cancel</Button>
                </Box>
              </Box>
            </Box>
          </SafeAreaView>
        </Box>
      </Box>
    </Modal>
  );
}
