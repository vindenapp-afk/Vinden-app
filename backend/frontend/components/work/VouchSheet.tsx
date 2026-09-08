/**
 * VouchSheet — the multi-step "vouch for skills" flow. Figma "Vouch Sheet / 1–4" (8722:*).
 * 1 pick skills the work demonstrates → 2 add an optional note → 3 submitting → 4 success.
 * Each selected skill is a `POST /works/:postId/vouches { skill, note? }`. A 429 shows the
 * soft rate-limit warning ("Vouch / Rate-limit soft warn" 8722:2510) instead of a hard error.
 */
import React, { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, TextInput } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@shopify/restyle';
import { Box, Text, Button, Icon, Tag } from '@hatch/ui';
import type { Theme } from '@hatch/ui';
import { useWorks } from '@/lib/works';

type Step = 'pick' | 'note' | 'submitting' | 'success';

export function VouchSheet({
  visible,
  postId,
  authorName,
  skills,
  onClose,
  onDone,
}: {
  visible: boolean;
  postId: string;
  authorName: string;
  skills: string[];
  onClose: () => void;
  onDone?: () => void;
}) {
  const theme = useTheme<Theme>();
  const { vouchSkill } = useWorks();
  const [step, setStep] = useState<Step>('pick');
  const [selected, setSelected] = useState<string[]>([]);
  const [note, setNote] = useState('');
  const [rateLimited, setRateLimited] = useState(false);

  useEffect(() => {
    if (visible) {
      setStep('pick');
      setSelected([]);
      setNote('');
      setRateLimited(false);
    }
  }, [visible]);

  const toggle = (s: string) => setSelected((prev) => (prev.includes(s) ? prev.filter((x) => x !== s) : [...prev, s]));

  const submit = async () => {
    setStep('submitting');
    setRateLimited(false);
    try {
      await Promise.all(selected.map((s) => vouchSkill(postId, s, note.trim() || undefined)));
      setStep('success');
      onDone?.();
    } catch (e: any) {
      const msg = String(e?.message ?? '');
      if (/rate|429|too many/i.test(msg)) {
        setRateLimited(true);
        setStep('note');
      } else {
        setStep('note');
        setRateLimited(false);
      }
    }
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Box flex={1} justifyContent="flex-end" style={{ backgroundColor: 'rgba(0,0,0,0.4)' }}>
        <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Dismiss" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} />
        <Box backgroundColor="bg" borderTopLeftRadius={6} borderTopRightRadius={6} style={{ maxHeight: '80%' }}>
          <SafeAreaView edges={['bottom']}>
            <Box alignItems="center" paddingTop={3} paddingBottom={2}>
              <Box width={40} height={5} borderRadius="full" backgroundColor="surfaceActive" />
            </Box>

            {step === 'success' ? (
              <Box alignItems="center" gap={3} paddingHorizontal={6} paddingVertical={8}>
                <Box width={56} height={56} borderRadius="full" backgroundColor="accentSubtle" alignItems="center" justifyContent="center">
                  <Icon name="check" size="lg" color="accent" />
                </Box>
                <Text variant="title" style={{ textAlign: 'center' }}>Vouch submitted</Text>
                <Text variant="body" color="textMuted" style={{ textAlign: 'center' }}>
                  You vouched for {selected.length} {selected.length === 1 ? 'skill' : 'skills'} on {authorName}&apos;s work.
                </Text>
                <Button variant="solid" color="accent" size={3} onPress={onClose}>Done</Button>
              </Box>
            ) : step === 'submitting' ? (
              <Box alignItems="center" gap={3} paddingVertical={10}>
                <Text variant="body" color="textMuted">Submitting your vouch…</Text>
              </Box>
            ) : (
              <>
                <Box paddingHorizontal={4} paddingBottom={3} borderBottomWidth={1} borderColor="border" gap={1}>
                  <Text variant="title">Vouch for skills</Text>
                  <Text variant="caption" color="textMuted">
                    {step === 'pick'
                      ? `Which skills does ${authorName}'s work demonstrate?`
                      : 'Add an optional note for the author.'}
                  </Text>
                </Box>

                <ScrollView showsVerticalScrollIndicator={false}>
                  <Box padding={4} gap={4}>
                    {skills.length === 0 ? (
                      <Text variant="body" color="textMuted">This work has no skills to vouch for yet.</Text>
                    ) : (
                      <Box flexDirection="row" alignItems="center" gap={2} flexWrap="wrap">
                        {skills.map((s) => (
                          <Tag key={s} size="md" selected={selected.includes(s)} onPress={() => step === 'pick' && toggle(s)}>
                            {s}
                          </Tag>
                        ))}
                      </Box>
                    )}

                    {step === 'note' ? (
                      <Box gap={2}>
                        <Text variant="label" color="text">Note (optional)</Text>
                        <Box borderWidth={1} borderColor="border" borderRadius={3} paddingHorizontal={3} paddingVertical={2} style={{ minHeight: 88 }}>
                          <TextInput
                            placeholder="Why does this work demonstrate these skills?"
                            placeholderTextColor={theme.colors.textSubtle}
                            value={note}
                            onChangeText={setNote}
                            multiline
                            maxLength={140}
                            accessibilityLabel="Vouch note"
                            style={{ flex: 1, fontSize: 14, lineHeight: 20, color: theme.colors.text, textAlignVertical: 'top', padding: 0 }}
                          />
                        </Box>
                        <Text variant="caption" color="textMuted">{note.length}/140</Text>
                        {rateLimited ? (
                          <Box flexDirection="row" alignItems="center" gap={2} backgroundColor="accentSubtle" borderRadius={3} padding={3}>
                            <Icon name="bell" size="sm" color="accent" />
                            <Text variant="caption" color="accentText" style={{ flex: 1 }}>
                              You&apos;re vouching a lot right now — please slow down and try again shortly.
                            </Text>
                          </Box>
                        ) : null}
                      </Box>
                    ) : null}
                  </Box>
                </ScrollView>

                <Box paddingHorizontal={4} paddingVertical={3} borderTopWidth={1} borderColor="border">
                  {step === 'pick' ? (
                    <Button variant="solid" color="accent" size={3} disabled={selected.length === 0} onPress={() => setStep('note')}>
                      {`Continue${selected.length > 0 ? ` (${selected.length})` : ''}`}
                    </Button>
                  ) : (
                    <Box flexDirection="row" alignItems="center" gap={2}>
                      <Box flex={1}>
                        <Button variant="soft" color="neutral" size={3} onPress={() => setStep('pick')}>Back</Button>
                      </Box>
                      <Box flex={1}>
                        <Button variant="solid" color="accent" size={3} disabled={selected.length === 0} onPress={submit}>Submit vouch</Button>
                      </Box>
                    </Box>
                  )}
                </Box>
              </>
            )}
          </SafeAreaView>
        </Box>
      </Box>
    </Modal>
  );
}

export default VouchSheet;
