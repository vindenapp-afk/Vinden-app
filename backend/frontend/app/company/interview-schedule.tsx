/**
 * Schedule Interview — request a candidate for an interview (Figma 7890:39340).
 * Date + time + mode (+ optional link/notes), posted against the application.
 *   POST /applications/:id/interviews
 */
import React, { useState } from 'react';
import { Alert, Platform, Pressable, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';
import DateTimePicker, { type DateTimePickerEvent } from '@react-native-community/datetimepicker';
import { Box, Text, Button, IconButton, Icon, Tag, TextField, TextArea } from '@hatch/ui';
import { useRecruiting, INTERVIEW_MODES } from '@/lib/recruiting';

function combine(day: Date, time: Date): Date {
  const d = new Date(day);
  d.setHours(time.getHours(), time.getMinutes(), 0, 0);
  return d;
}

function PickerField({ label, value, placeholder, icon, onPress }: { label: string; value?: string; placeholder: string; icon: 'calendar'; onPress: () => void }) {
  return (
    <Box flex={1} gap={1}>
      <Text variant="caption" color="textMuted">{label}</Text>
      <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label}>
        <Box flexDirection="row" alignItems="center" gap={2} height={40} paddingHorizontal={3} borderWidth={1} borderColor="border" borderRadius={2} backgroundColor="surface">
          <Icon name={icon} size="sm" color={value ? 'text' : 'textSubtle'} />
          <Text variant="body" color={value ? 'text' : 'textSubtle'} style={{ fontSize: 14 }}>{value || placeholder}</Text>
        </Box>
      </Pressable>
    </Box>
  );
}

export default function InterviewScheduleScreen() {
  const params = useLocalSearchParams<{ applicationId: string }>();
  const applicationId = String(params.applicationId);
  const { scheduleInterview } = useRecruiting();

  const [day, setDay] = useState<Date | null>(null);
  const [time, setTime] = useState<Date | null>(null);
  const [picker, setPicker] = useState<'day' | 'time' | null>(null);
  const [mode, setMode] = useState<'online' | 'in_person'>('online');
  const [duration, setDuration] = useState('30');
  const [link, setLink] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const scheduledAt = day && time ? combine(day, time) : null;
  const inPast = scheduledAt ? scheduledAt.getTime() <= Date.now() : false;
  const canSubmit = !!scheduledAt && !inPast && !saving;

  const onPick = (e: DateTimePickerEvent, selected?: Date) => {
    const which = picker;
    if (Platform.OS === 'android') setPicker(null);
    if (e.type === 'dismissed' || !selected) return;
    if (which === 'day') setDay(selected);
    else setTime(selected);
  };

  const submit = async () => {
    if (!canSubmit || !scheduledAt) return;
    setSaving(true);
    const mins = parseInt(duration, 10);
    try {
      await scheduleInterview(applicationId, {
        scheduledAt: scheduledAt.toISOString(),
        durationMinutes: Number.isFinite(mins) && mins > 0 ? mins : 30,
        mode,
        locationOrLink: link.trim() || undefined,
        notes: notes.trim() || undefined,
      });
      router.back();
    } catch (e: any) {
      Alert.alert('Could not schedule', e?.message ?? 'Please try again.');
      setSaving(false);
    }
  };

  return (
    <Box flex={1} backgroundColor="bg">
      <SafeAreaView style={{ flex: 1 }} edges={['top', 'bottom']}>
        <Box flexDirection="row" alignItems="center" justifyContent="space-between" paddingHorizontal={2} paddingVertical={1} borderBottomWidth={1} borderColor="border">
          <IconButton name="close" accessibilityLabel="Cancel" variant="ghost" color="neutral" size={2} onPress={() => router.back()} />
          <Text variant="title">Schedule interview</Text>
          <Box width={40} />
        </Box>

        <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={{ padding: 16, gap: 16 }}>
          <Box flexDirection="row" gap={3}>
            <PickerField label="Date" icon="calendar" placeholder="Pick a date" value={day ? day.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : undefined} onPress={() => setPicker('day')} />
            <PickerField label="Time" icon="calendar" placeholder="Pick a time" value={time ? time.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }) : undefined} onPress={() => setPicker('time')} />
          </Box>
          {inPast ? <Text variant="caption" color="dangerText">Pick a time in the future.</Text> : null}

          {picker ? (
            <DateTimePicker
              value={(picker === 'day' ? day : time) ?? new Date()}
              mode={picker === 'day' ? 'date' : 'time'}
              display="default"
              minimumDate={picker === 'day' ? new Date() : undefined}
              onChange={onPick}
            />
          ) : null}

          <Box gap={1}>
            <Text variant="caption" color="textMuted">Mode</Text>
            <Box flexDirection="row" gap={2}>
              {INTERVIEW_MODES.map((m) => <Tag key={m.key} size="md" selected={mode === m.key} onPress={() => setMode(m.key)}>{m.label}</Tag>)}
            </Box>
          </Box>

          <TextField label="Duration (minutes)" placeholder="30" value={duration} onChangeText={setDuration} keyboardType="number-pad" accessibilityLabel="Duration in minutes" />
          <TextField label={mode === 'in_person' ? 'Location' : 'Meeting link'} placeholder={mode === 'in_person' ? 'Address' : 'https://…'} value={link} onChangeText={setLink} autoCapitalize="none" accessibilityLabel="Location or link" />
          <TextArea label="Notes (optional)" placeholder="Anything the candidate should know" value={notes} onChangeText={setNotes} maxLength={1000} accessibilityLabel="Notes" />
        </ScrollView>

        <Box paddingHorizontal={4} paddingVertical={3} borderTopWidth={1} borderColor="border">
          <Button variant="solid" color="accent" size={3} disabled={!canSubmit} onPress={submit}>{saving ? 'Requesting…' : 'Request candidate'}</Button>
        </Box>
      </SafeAreaView>
    </Box>
  );
}
