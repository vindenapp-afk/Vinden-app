/**
 * ReportSheet — the shared "why are you reporting this?" bottom sheet.
 * A reason list plus an optional detail field, used for posts, comments and
 * events (all three take the same `{ reason, detail? }` body server-side).
 *
 * The caller owns the request: `onSubmit` returns a promise, and the sheet stays
 * open (with the error) if it rejects, so a failed report is never silent.
 */
import React, { useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@shopify/restyle';
import { Box, Text, Button, Icon, TextArea } from '@hatch/ui';
import type { Theme } from '@hatch/ui';
import { REPORT_REASONS } from '@/lib/engagement';

export function ReportSheet({
  visible,
  title = 'Report',
  subtitle = 'Your report is anonymous. We review every one.',
  onClose,
  onSubmit,
}: {
  visible: boolean;
  title?: string;
  subtitle?: string;
  onClose: () => void;
  onSubmit: (reason: string, detail?: string) => Promise<unknown>;
}) {
  const theme = useTheme<Theme>();
  const [reason, setReason] = useState<string | null>(null);
  const [detail, setDetail] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const close = () => {
    setReason(null);
    setDetail('');
    setError(null);
    onClose();
  };

  const submit = async () => {
    if (!reason || busy) return;
    setBusy(true);
    setError(null);
    try {
      await onSubmit(reason, detail.trim() || undefined);
      close();
    } catch (e: any) {
      setError(e?.message ?? 'Could not send that report. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={close}>
      <Box flex={1} justifyContent="flex-end" style={{ backgroundColor: 'rgba(0,0,0,0.4)' }}>
        <Pressable
          onPress={close}
          accessibilityRole="button"
          accessibilityLabel="Dismiss"
          style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}
        />
        <Box backgroundColor="bg" borderTopLeftRadius={6} borderTopRightRadius={6} style={{ maxHeight: '85%' }}>
          <SafeAreaView edges={['bottom']}>
            <Box alignItems="center" paddingTop={3} paddingBottom={2}>
              <Box width={40} height={5} borderRadius="full" backgroundColor="surfaceActive" />
            </Box>

            <Box paddingHorizontal={4} paddingBottom={2} gap={1}>
              <Text variant="title">{title}</Text>
              <Text variant="caption" color="textMuted">{subtitle}</Text>
            </Box>

            <ScrollView keyboardShouldPersistTaps="handled">
              {REPORT_REASONS.map((r) => {
                const selected = reason === r;
                return (
                  <Pressable
                    key={r}
                    onPress={() => setReason(r)}
                    accessibilityRole="radio"
                    accessibilityState={{ selected }}
                  >
                    <Box
                      flexDirection="row"
                      alignItems="center"
                      justifyContent="space-between"
                      paddingHorizontal={4}
                      paddingVertical={3}
                      borderBottomWidth={1}
                      borderColor="border"
                    >
                      <Text variant="body" color={selected ? 'accent' : 'text'}>{r}</Text>
                      {selected ? <Icon name="check" size="sm" color="accent" /> : null}
                    </Box>
                  </Pressable>
                );
              })}

              <Box paddingHorizontal={4} paddingTop={3} gap={2}>
                <TextArea
                  label="Anything else? (optional)"
                  placeholder="Add context for the review team"
                  value={detail}
                  onChangeText={setDetail}
                  maxLength={1000}
                  accessibilityLabel="Report detail"
                />
                {error ? <Text variant="caption" color="dangerText">{error}</Text> : null}
              </Box>
            </ScrollView>

            <Box flexDirection="row" alignItems="center" gap={2} padding={4}>
              <Box flex={1}>
                <Button variant="outline" color="neutral" size={2} onPress={close}>Cancel</Button>
              </Box>
              <Box flex={1}>
                <Button variant="solid" color="error" size={2} disabled={!reason || busy} onPress={submit}>
                  {busy ? 'Sending…' : 'Report'}
                </Button>
              </Box>
            </Box>
            {busy ? (
              <Box position="absolute" alignItems="center" justifyContent="center" style={{ top: 0, left: 0, right: 0, bottom: 0 }} pointerEvents="none">
                <ActivityIndicator color={theme.colors.accent} />
              </Box>
            ) : null}
          </SafeAreaView>
        </Box>
      </Box>
    </Modal>
  );
}

export default ReportSheet;
