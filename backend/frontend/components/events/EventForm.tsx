/**
 * EventForm — the shared create/edit event form (fields + date-time pickers + inline validation).
 * Used by app/event/new.tsx (create) and app/event/edit/[id].tsx (edit) so the two never drift.
 * Emits a normalised `EventFormValues`; the parent maps it to the create/update API body.
 *
 * Validation mirrors the server (createEventSchema): end after start, start in the future, and an
 * https meeting URL — surfaced inline instead of as a 422. Date/time use
 * @react-native-community/datetimepicker (bundled in Expo Go).
 */
import React, { useMemo, useState } from 'react';
import { Platform, Pressable, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import DateTimePicker, { type DateTimePickerEvent } from '@react-native-community/datetimepicker';
import { Box, Text, Button, IconButton, Icon, Tag, TextField, TextArea } from '@hatch/ui';
import {
  EVENT_CATEGORIES,
  EVENT_CATEGORY_LABELS,
  EVENT_TYPES,
  EVENT_TYPE_LABELS,
  type EventCategory,
  type EventType,
} from '@/lib/events';

export type EventFormValues = {
  title: string;
  description: string;
  startAt: Date;
  endAt: Date;
  timezone: string;
  venue: string;
  meetingUrl: string;
  capacity: number | null;
  category: EventCategory;
  eventType: EventType;
  priceType: 'free' | 'paid';
};

export type EventFormInitial = Partial<{
  title: string;
  description: string;
  startAt: Date;
  endAt: Date;
  venue: string;
  meetingUrl: string;
  capacity: number | null;
  category: EventCategory;
  eventType: EventType;
  priceType: 'free' | 'paid';
}>;

type PickerTarget = 'day' | 'start' | 'end';

function Section({ title, children }: { title?: string; children: React.ReactNode }) {
  return (
    <Box gap={3} paddingHorizontal={4} paddingVertical={4} borderBottomWidth={1} borderColor="border">
      {title ? <Text variant="bodyStrong">{title}</Text> : null}
      {children}
    </Box>
  );
}

/** A tappable field that reads like a TextField but opens a picker. */
function PickerField({
  label,
  value,
  placeholder,
  errorText,
  icon,
  onPress,
}: {
  label: string;
  value?: string;
  placeholder: string;
  errorText?: string;
  icon?: 'calendar';
  onPress: () => void;
}) {
  return (
    <Box gap={1}>
      <Text variant="caption" color="textMuted">{label}</Text>
      <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`${label}${value ? `, ${value}` : ', not set'}`}>
        <Box
          flexDirection="row"
          alignItems="center"
          gap={2}
          height={32}
          paddingHorizontal={3}
          borderWidth={1}
          borderColor={errorText ? 'danger' : 'border'}
          borderRadius={2}
          backgroundColor="surface"
        >
          {icon ? <Icon name={icon} size="sm" color={value ? 'text' : 'textSubtle'} /> : null}
          <Text variant="body" color={value ? 'text' : 'textSubtle'} numberOfLines={1} style={{ fontSize: 14 }}>
            {value || placeholder}
          </Text>
        </Box>
      </Pressable>
      {errorText ? <Text variant="caption" color="dangerText">{errorText}</Text> : null}
    </Box>
  );
}

/** Merge a day's date parts with a time's clock parts. */
function combine(day: Date, time: Date): Date {
  const d = new Date(day);
  d.setHours(time.getHours(), time.getMinutes(), 0, 0);
  return d;
}
const fmtDay = (d: Date) =>
  d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
const fmtTime = (d: Date) => d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });

export function EventForm({
  screenTitle,
  submitLabel,
  submittingLabel,
  submitting,
  initial,
  communityNote,
  onSubmit,
  footer,
}: {
  screenTitle: string;
  submitLabel: string;
  submittingLabel: string;
  submitting: boolean;
  initial?: EventFormInitial;
  communityNote?: boolean;
  onSubmit: (v: EventFormValues) => void;
  footer?: React.ReactNode;
}) {
  const [title, setTitle] = useState(initial?.title ?? '');
  const [description, setDescription] = useState(initial?.description ?? '');
  const [day, setDay] = useState<Date | null>(initial?.startAt ?? null);
  const [startTime, setStartTime] = useState<Date | null>(initial?.startAt ?? null);
  const [endTime, setEndTime] = useState<Date | null>(initial?.endAt ?? null);
  const [picker, setPicker] = useState<PickerTarget | null>(null);
  const [venue, setVenue] = useState(initial?.venue ?? '');
  const [meetingUrl, setMeetingUrl] = useState(initial?.meetingUrl ?? '');
  const [capacity, setCapacity] = useState(initial?.capacity != null ? String(initial.capacity) : '');
  const [category, setCategory] = useState<EventCategory>(initial?.category ?? 'networking');
  const [eventType, setEventType] = useState<EventType>(initial?.eventType ?? 'workshop');
  const [priceType, setPriceType] = useState<'free' | 'paid'>(initial?.priceType ?? 'free');

  const timezone = useMemo(() => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC', []);

  const startAt = day && startTime ? combine(day, startTime) : null;
  const endAt = day && endTime ? combine(day, endTime) : null;

  const startError = startAt && startAt.getTime() <= Date.now() ? 'Must be in the future' : undefined;
  const endError = startAt && endAt && endAt.getTime() <= startAt.getTime() ? 'Must be after the start time' : undefined;
  const urlError =
    meetingUrl.trim() && !meetingUrl.trim().startsWith('https://') ? 'Meeting link must start with https://' : undefined;
  // createEventSchema refuses an event with neither a venue nor a meeting URL.
  // Surface it inline instead of letting the submit come back as a 422.
  const placeMissing = !venue.trim() && !meetingUrl.trim();

  const canSubmit =
    title.trim().length > 0 && !!startAt && !!endAt && !startError && !endError && !urlError && !placeMissing && !submitting;

  const onPickerChange = (target: PickerTarget) => (event: DateTimePickerEvent, selected?: Date) => {
    if (Platform.OS === 'android') setPicker(null);
    if (event.type === 'dismissed' || !selected) return;
    if (target === 'day') setDay(selected);
    else if (target === 'start') {
      setStartTime(selected);
      if (!endTime) {
        const plusHour = new Date(selected);
        plusHour.setHours(plusHour.getHours() + 1);
        setEndTime(plusHour);
      }
    } else setEndTime(selected);
  };

  const pickerValue = (): Date => {
    const now = new Date();
    if (picker === 'day') return day ?? now;
    if (picker === 'start') return startTime ?? now;
    return endTime ?? startTime ?? now;
  };

  const submit = () => {
    if (!canSubmit || !startAt || !endAt) return;
    const cap = parseInt(capacity, 10);
    onSubmit({
      title: title.trim(),
      description: description.trim(),
      startAt,
      endAt,
      timezone,
      venue: venue.trim(),
      meetingUrl: meetingUrl.trim(),
      capacity: Number.isFinite(cap) && cap > 0 ? cap : null,
      category,
      eventType,
      priceType,
    });
  };

  return (
    <Box flex={1} backgroundColor="bg">
      <SafeAreaView style={{ flex: 1 }} edges={['top', 'bottom']}>
        <Box
          flexDirection="row"
          alignItems="center"
          justifyContent="space-between"
          paddingHorizontal={2}
          paddingVertical={1}
          borderBottomWidth={1}
          borderColor="border"
        >
          <IconButton name="close" accessibilityLabel="Close" variant="ghost" color="neutral" size={2} onPress={() => router.back()} />
          <Text variant="title">{screenTitle}</Text>
          <Box paddingRight={2}>
            <Button variant="solid" color="accent" size={2} disabled={!canSubmit} onPress={submit}>
              {submitting ? submittingLabel : submitLabel}
            </Button>
          </Box>
        </Box>

        <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          {communityNote ? (
            <Box paddingHorizontal={4} paddingTop={3}>
              <Text variant="caption" color="accent">This event will be posted to the community.</Text>
            </Box>
          ) : null}

          <Section>
            <TextField label="Title" placeholder="What is the event called?" value={title} onChangeText={setTitle} maxLength={120} accessibilityLabel="Event title" />
            <TextArea label="Description" placeholder="What should people expect?" value={description} onChangeText={setDescription} maxLength={1000} accessibilityLabel="Event description" />
          </Section>

          <Section title="When">
            <PickerField label="Date" icon="calendar" placeholder="Pick a date" value={day ? fmtDay(day) : undefined} onPress={() => setPicker('day')} />
            <Box flexDirection="row" gap={3}>
              <Box flex={1}>
                <PickerField label="Starts" placeholder="Pick a time" value={startTime ? fmtTime(startTime) : undefined} errorText={startError} onPress={() => setPicker('start')} />
              </Box>
              <Box flex={1}>
                <PickerField label="Ends" placeholder="Pick a time" value={endTime ? fmtTime(endTime) : undefined} errorText={endError} onPress={() => setPicker('end')} />
              </Box>
            </Box>
            <Text variant="caption" color="textMuted">Times are in {timezone}.</Text>

            {picker ? (
              <Box gap={2}>
                <DateTimePicker
                  value={pickerValue()}
                  mode={picker === 'day' ? 'date' : 'time'}
                  display="default"
                  minimumDate={picker === 'day' ? new Date() : undefined}
                  onChange={onPickerChange(picker)}
                />
                {Platform.OS === 'ios' ? (
                  <Button variant="soft" color="accent" size={1} onPress={() => setPicker(null)}>Done</Button>
                ) : null}
              </Box>
            ) : null}
          </Section>

          <Section title="Where">
            <TextField label="Venue" placeholder="Address or place" value={venue} onChangeText={setVenue} maxLength={300} accessibilityLabel="Venue" />
            <TextField label="Meeting link" placeholder="https://…" value={meetingUrl} onChangeText={setMeetingUrl} errorText={urlError} autoCapitalize="none" keyboardType="url" accessibilityLabel="Meeting link" />
            <Text variant="caption" color={placeMissing ? 'dangerText' : 'textMuted'}>
              {placeMissing
                ? 'Add a venue or a meeting link — an event needs at least one.'
                : 'In-person events need a venue; online events need a meeting link.'}
            </Text>
          </Section>

          <Section title="Category">
            <Box flexDirection="row" alignItems="center" gap={2} flexWrap="wrap">
              {EVENT_CATEGORIES.map((c) => (
                <Tag key={c} size="md" selected={category === c} onPress={() => setCategory(c)}>{EVENT_CATEGORY_LABELS[c]}</Tag>
              ))}
            </Box>
          </Section>

          <Section title="Type">
            <Box flexDirection="row" alignItems="center" gap={2} flexWrap="wrap">
              {EVENT_TYPES.map((t) => (
                <Tag key={t} size="md" selected={eventType === t} onPress={() => setEventType(t)}>{EVENT_TYPE_LABELS[t]}</Tag>
              ))}
            </Box>
          </Section>

          <Section title="Details">
            <Box flexDirection="row" alignItems="center" gap={2}>
              <Tag size="md" selected={priceType === 'free'} onPress={() => setPriceType('free')}>Free</Tag>
              <Tag size="md" selected={priceType === 'paid'} onPress={() => setPriceType('paid')}>Paid</Tag>
            </Box>
            <TextField label="Capacity" placeholder="Leave empty for unlimited" value={capacity} onChangeText={setCapacity} keyboardType="number-pad" accessibilityLabel="Capacity" />
          </Section>

          {footer}

          <Box height={32} />
        </ScrollView>
      </SafeAreaView>
    </Box>
  );
}

export default EventForm;
