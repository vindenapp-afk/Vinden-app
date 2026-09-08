/**
 * Edit Event (admin/creator). Figma "Event — Edit (Admin)" (4749:14894).
 * Reached from the event detail "Edit Event" action (shown only when `canEdit`). Prefills the
 * shared <EventForm/> from the raw event, saves via PATCH /events/:id, and offers admin actions:
 * Publish (draft → live) and Cancel event. Empty venue/link/capacity are left unchanged, not cleared.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';
import { useTheme } from '@shopify/restyle';
import { Box, Text, Button, IconButton } from '@hatch/ui';
import type { Theme } from '@hatch/ui';
import { EventForm, type EventFormValues, type EventFormInitial } from '@/components/events/EventForm';
import {
  useEvents,
  EVENT_CATEGORIES,
  EVENT_TYPES,
  type ApiEventDetail,
  type EventCategory,
  type EventType,
  type UpdateEventBody,
} from '@/lib/events';

const asCategory = (c: string | null): EventCategory =>
  (EVENT_CATEGORIES as readonly string[]).includes(c ?? '') ? (c as EventCategory) : 'networking';
const asType = (t: string | null): EventType =>
  (EVENT_TYPES as readonly string[]).includes(t ?? '') ? (t as EventType) : 'workshop';

export default function EditEventScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const eid = String(id);
  const theme = useTheme<Theme>();
  const { getEventDetail, update, publish, cancel } = useEvents();

  const [detail, setDetail] = useState<ApiEventDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      setError(null);
      setDetail(await getEventDetail(eid));
    } catch (e: any) {
      setError(e?.message ?? 'Could not load this event.');
    } finally {
      setLoading(false);
    }
  }, [getEventDetail, eid]);

  useEffect(() => {
    load();
  }, [load]);

  const submit = async (v: EventFormValues) => {
    setSaving(true);
    try {
      const body: UpdateEventBody = {
        title: v.title,
        startAt: v.startAt.toISOString(),
        endAt: v.endAt.toISOString(),
        timezone: v.timezone,
        category: v.category,
        eventType: v.eventType,
        priceType: v.priceType,
        ...(v.description ? { description: v.description } : {}),
        ...(v.venue ? { venue: v.venue } : {}),
        ...(v.meetingUrl ? { meetingUrl: v.meetingUrl } : {}),
        ...(v.capacity != null ? { capacity: v.capacity } : {}),
      };
      await update(eid, body);
      router.back();
    } catch (e: any) {
      Alert.alert('Could not save event', e?.message ?? 'Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const onPublish = () => {
    publish(eid)
      .then(() => {
        router.back();
        setTimeout(() => Alert.alert('Published', 'Your event is now live.'), 200);
      })
      .catch((e: any) => Alert.alert('Could not publish', e?.message ?? 'Please try again.'));
  };

  const onCancel = () => {
    Alert.alert('Cancel event', 'This notifies attendees and cannot be undone. Continue?', [
      { text: 'Keep event', style: 'cancel' },
      {
        text: 'Cancel event',
        style: 'destructive',
        onPress: () =>
          cancel(eid)
            .then(() => {
              router.back();
              setTimeout(() => Alert.alert('Event cancelled', 'Attendees have been notified.'), 200);
            })
            .catch((e: any) => Alert.alert('Could not cancel', e?.message ?? 'Please try again.')),
      },
    ]);
  };

  if (loading) {
    return (
      <Box flex={1} backgroundColor="bg">
        <SafeAreaView style={{ flex: 1 }} edges={['top']}>
          <Box flex={1} alignItems="center" justifyContent="center">
            <ActivityIndicator color={theme.colors.accent} />
          </Box>
        </SafeAreaView>
      </Box>
    );
  }

  if (error || !detail || !detail.canEdit) {
    return (
      <Box flex={1} backgroundColor="bg">
        <SafeAreaView style={{ flex: 1 }} edges={['top']}>
          <Box flexDirection="row" alignItems="center" paddingHorizontal={2} paddingVertical={1} borderBottomWidth={1} borderColor="border">
            <IconButton name="close" accessibilityLabel="Close" variant="ghost" color="neutral" size={2} onPress={() => router.back()} />
          </Box>
          <Box flex={1} alignItems="center" justifyContent="center" gap={3} padding={6}>
            <Text variant="body" color="textMuted" style={{ textAlign: 'center' }}>
              {error ?? (detail ? "You don't have permission to edit this event." : 'This event is unavailable.')}
            </Text>
            {error ? <Button variant="soft" color="accent" size={2} onPress={load}>Try again</Button> : null}
          </Box>
        </SafeAreaView>
      </Box>
    );
  }

  const initial: EventFormInitial = {
    title: detail.title,
    description: detail.description ?? '',
    startAt: new Date(detail.startAt),
    endAt: new Date(detail.endAt),
    venue: detail.venue ?? '',
    meetingUrl: detail.meetingUrl ?? '',
    capacity: detail.capacity,
    category: asCategory(detail.category),
    eventType: asType(detail.eventType),
    priceType: detail.priceType === 'paid' ? 'paid' : 'free',
  };

  const canCancel = detail.status !== 'cancelled' && detail.status !== 'past';

  return (
    <EventForm
      screenTitle="Edit Event"
      submitLabel="Save"
      submittingLabel="Saving…"
      submitting={saving}
      initial={initial}
      onSubmit={submit}
      footer={
        <Box paddingHorizontal={4} paddingVertical={4} gap={3}>
          {detail.status === 'draft' ? (
            <Button variant="solid" color="success" size={3} onPress={onPublish}>Publish event</Button>
          ) : null}
          {canCancel ? (
            <Button variant="soft" color="error" size={3} onPress={onCancel}>Cancel event</Button>
          ) : null}
        </Box>
      }
    />
  );
}
