/**
 * New Event — create an event, optionally scoped to a community.
 * Reached from the community detail Events tab (`?communityId=…`) or the Events tab "+ New".
 * Create → POST /events. The form + validation live in the shared <EventForm/>.
 */
import React, { useState } from 'react';
import { Alert } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { EventForm, type EventFormValues } from '@/components/events/EventForm';
import { useEvents, type CreateEventBody } from '@/lib/events';

export default function NewEventScreen() {
  const { communityId } = useLocalSearchParams<{ communityId?: string }>();
  const { create } = useEvents();
  const [creating, setCreating] = useState(false);

  const submit = async (v: EventFormValues) => {
    setCreating(true);
    try {
      const body: CreateEventBody = {
        title: v.title,
        startAt: v.startAt.toISOString(),
        endAt: v.endAt.toISOString(),
        timezone: v.timezone,
        category: v.category,
        eventType: v.eventType,
        priceType: v.priceType,
        status: 'published',
        ...(v.description ? { description: v.description } : {}),
        ...(v.venue ? { venue: v.venue } : {}),
        ...(v.meetingUrl ? { meetingUrl: v.meetingUrl } : {}),
        ...(v.capacity != null ? { capacity: v.capacity } : {}),
        ...(communityId ? { communityId: String(communityId) } : {}),
      };
      await create(body);
      router.back();
    } catch (e: any) {
      Alert.alert('Could not create event', e?.message ?? 'Please try again.');
    } finally {
      setCreating(false);
    }
  };

  return (
    <EventForm
      screenTitle="New Event"
      submitLabel="Create"
      submittingLabel="Creating…"
      submitting={creating}
      communityNote={!!communityId}
      onSubmit={submit}
    />
  );
}
