/**
 * Event detail. Figma "Event — Default" (4413:19965).
 * Hero (colour placeholder — the DTO carries a posterMediaId with no URL) + title, date/time,
 * venue, attendees & seats, host/community, meta grid, description, speakers, guidelines, and a
 * pinned Attend / Withdraw bar.
 *   GET /events/:id · POST/DELETE /events/:id/rsvp · POST /events/:id/save
 */
import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, Share } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useLocalSearchParams, useFocusEffect } from 'expo-router';
import { useTheme } from '@shopify/restyle';
import { Box, Text, Button, Icon, IconButton, Tag } from '@hatch/ui';
import type { Theme } from '@hatch/ui';
import { CircleAvatar } from '@/components/home/CircleAvatar';
import { useEvents, mapEventDetail, type EventDetailVM } from '@/lib/events';
import { ReportSheet } from '@/components/moderation/ReportSheet';

function MetaRow({ label, value }: { label: string; value: string }) {
  return (
    <Box flexDirection="row" alignItems="center" justifyContent="space-between" paddingVertical={2}>
      <Text variant="label" color="textMuted">{label}</Text>
      <Text variant="label" color="text" numberOfLines={1} style={{ flexShrink: 1, textAlign: 'right' }}>{value}</Text>
    </Box>
  );
}

function titleCase(s: string): string {
  return s.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

export default function EventDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const eid = String(id);
  const theme = useTheme<Theme>();
  const { getEventDetail, rsvp, unrsvp, toggleSave, calendarIcs, report } = useEvents();

  const [event, setEvent] = useState<EventDetailVM | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [working, setWorking] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [reporting, setReporting] = useState(false);

  const load = useCallback(async () => {
    try {
      setError(null);
      const d = await getEventDetail(eid);
      setEvent(mapEventDetail(d));
    } catch (e: any) {
      setError(e?.message ?? 'Could not load this event.');
    } finally {
      setLoading(false);
    }
  }, [getEventDetail, eid]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const onToggleRsvp = useCallback(async () => {
    if (!event || working) return;
    setWorking(true);
    const wasAttending = event.isAttending;
    setEvent({ ...event, isAttending: !wasAttending });
    try {
      await (wasAttending ? unrsvp(eid) : rsvp(eid));
      await load();
    } catch (e: any) {
      setEvent((prev) => (prev ? { ...prev, isAttending: wasAttending } : prev));
      Alert.alert(wasAttending ? 'Could not withdraw' : 'Could not RSVP', e?.message ?? 'Please try again.');
    } finally {
      setWorking(false);
    }
  }, [event, working, unrsvp, rsvp, eid, load]);

  /**
   * The .ics export. There is no calendar-write permission in the app, so the file
   * is handed to the OS share sheet — Calendar is one of the targets that accepts it.
   */
  const addToCalendar = useCallback(async () => {
    try {
      const ics = await calendarIcs(eid);
      await Share.share({ message: ics, title: `${event?.title ?? 'Event'}.ics` });
    } catch (e: any) {
      Alert.alert('Could not export', e?.message ?? 'Please try again.');
    }
  }, [calendarIcs, eid, event]);

  const onSave = useCallback(() => {
    if (!event) return;
    const was = event.isSaved;
    setEvent({ ...event, isSaved: !was });
    toggleSave(eid)
      .then(() => load())
      .catch((e: any) => {
        setEvent((prev) => (prev ? { ...prev, isSaved: was } : prev));
        Alert.alert('Could not save', e?.message ?? 'Please try again.');
      });
  }, [event, toggleSave, eid, load]);

  /** Share sheet: the link, the .ics file, or report — everything the top bar offers. */
  const onShare = useCallback(() => {
    Alert.alert(event?.title ?? 'Event', undefined, [
      {
        text: 'Share event',
        onPress: () =>
          Share.share({ message: `Check out "${event?.title ?? 'this event'}" on Hatch` }).catch(() => {}),
      },
      { text: 'Add to calendar', onPress: () => addToCalendar() },
      { text: 'Report event', style: 'destructive', onPress: () => setReporting(true) },
      { text: 'Cancel', style: 'cancel' },
    ]);
  }, [event, addToCalendar]);

  const accent = event ? theme.controlColors[event.accent] : null;
  const isPast = event?.status === 'past';
  const isFull = event ? event.seatsLeft === 0 && !event.isAttending : false;

  return (
    <Box flex={1} backgroundColor="bg">
      <SafeAreaView style={{ flex: 1 }} edges={['top']}>
        {/* Top bar */}
        <Box
          flexDirection="row"
          alignItems="center"
          justifyContent="space-between"
          paddingHorizontal={2}
          paddingVertical={1}
          borderBottomWidth={1}
          borderColor="border"
        >
          <IconButton name="chevronLeft" accessibilityLabel="Back" variant="ghost" color="neutral" size={2} onPress={() => router.back()} />
          <Text variant="title" numberOfLines={1} style={{ flex: 1, textAlign: 'center' }}>Event</Text>
          <Box flexDirection="row" alignItems="center">
            <IconButton
              name="bookmark"
              accessibilityLabel={event?.isSaved ? 'Unsave event' : 'Save event'}
              variant="ghost"
              color={event?.isSaved ? 'accent' : 'neutral'}
              size={2}
              onPress={onSave}
            />
            <IconButton name="share" accessibilityLabel="Share event" variant="ghost" color="neutral" size={2} onPress={onShare} />
          </Box>
        </Box>

        {loading ? (
          <Box flex={1} alignItems="center" justifyContent="center">
            <ActivityIndicator color={theme.colors.accent} />
          </Box>
        ) : error || !event ? (
          <Box flex={1} alignItems="center" justifyContent="center" gap={3} padding={6}>
            <Icon name="calendar" size="lg" color="textMuted" />
            <Text variant="body" color="textMuted" style={{ textAlign: 'center' }}>{error ?? 'This event is unavailable.'}</Text>
            <Button variant="soft" color="accent" size={2} onPress={load}>Try again</Button>
          </Box>
        ) : (
          <>
            <ScrollView showsVerticalScrollIndicator={false}>
              {/* Hero (colour placeholder) */}
              <Box style={{ height: 180, backgroundColor: accent!.soft.bg }} alignItems="center" justifyContent="center">
                <Icon name="calendar" size="lg" tint={accent!.solid.bg} />
                <Box
                  position="absolute"
                  alignItems="center"
                  borderRadius={4}
                  paddingHorizontal={3}
                  paddingVertical={2}
                  style={{ right: 16, bottom: 16, backgroundColor: accent!.solid.bg }}
                >
                  <Text variant="label" style={{ color: accent!.solid.fg }}>{event.dateLabel}</Text>
                </Box>
                {event.status === 'live' ? (
                  <Box
                    position="absolute"
                    borderRadius="full"
                    paddingHorizontal={2}
                    paddingVertical={1}
                    style={{ left: 16, bottom: 16, backgroundColor: theme.colors.danger }}
                  >
                    <Text variant="caption" style={{ color: theme.colors.onDanger }}>● LIVE</Text>
                  </Box>
                ) : null}
              </Box>

              <Box padding={4} gap={4}>
                {/* Title + key facts */}
                <Box gap={2}>
                  <Text variant="heading">{event.title}</Text>
                  <Box flexDirection="row" alignItems="center" gap={2}>
                    <Icon name="calendar" size="sm" color="textMuted" />
                    <Text variant="label" color="text">{event.dateLabel} · {event.timeLabel}</Text>
                  </Box>
                  <Box flexDirection="row" alignItems="center" gap={2}>
                    <Icon name="location" size="sm" color="textMuted" />
                    <Text variant="label" color="text" numberOfLines={1}>{event.venue}</Text>
                  </Box>
                </Box>

                {/* Attendees — tap through to the full guest list */}
                <Pressable
                  onPress={() =>
                    router.push({ pathname: '/event/attendees', params: { id: eid, title: event.title } })
                  }
                  accessibilityRole="button"
                  accessibilityLabel="See who's attending"
                >
                  <Box flexDirection="row" alignItems="center" gap={3}>
                    {event.attendeeNames.length > 0 ? (
                      <Box flexDirection="row" alignItems="center">
                        {event.attendeeNames.slice(0, 3).map((n) => (
                          <Box key={n} style={{ marginRight: -8 }} borderWidth={2} borderColor="bg" borderRadius="full">
                            <CircleAvatar size={28} name={n} />
                          </Box>
                        ))}
                      </Box>
                    ) : null}
                    <Text variant="label" color="text">
                      {event.attendeeCount}{event.capacity != null ? ` / ${event.capacity}` : ''} attending
                    </Text>
                    {event.seatsLeft != null ? (
                      <Text variant="caption" color="textMuted">{event.seatsLeft} seats left</Text>
                    ) : null}
                    <Icon name="chevronRight" size="sm" color="textSubtle" />
                  </Box>
                </Pressable>

                {/* Host */}
                <Text variant="caption" color="textMuted">
                  Hosted by {event.hostName}
                  {event.communityName ? ` in ${event.communityName}` : ''}
                </Text>

                {/* Meta */}
                <Box borderTopWidth={1} borderBottomWidth={1} borderColor="border" paddingVertical={1}>
                  {event.durationLabel ? <MetaRow label="Duration" value={event.durationLabel} /> : null}
                  {event.eventType ? <MetaRow label="Type" value={titleCase(event.eventType)} /> : null}
                  {event.category ? <MetaRow label="Category" value={titleCase(event.category)} /> : null}
                  <MetaRow label="Price" value={event.isFree ? 'Free' : 'Paid'} />
                  <MetaRow label="Venue" value={event.venue} />
                </Box>

                {/* Description */}
                {event.description ? (
                  <Box gap={2}>
                    <Text variant="bodyStrong">About this event</Text>
                    <Text variant="body" color="text" numberOfLines={expanded ? undefined : 4} style={{ fontSize: 14, lineHeight: 20 }}>
                      {event.description}
                    </Text>
                    {!expanded && event.description.length > 180 ? (
                      <Pressable onPress={() => setExpanded(true)} hitSlop={6} accessibilityRole="button">
                        <Text variant="label" color="accent">Read more</Text>
                      </Pressable>
                    ) : null}
                  </Box>
                ) : null}

                {/* Tags */}
                {event.tags.length > 0 ? (
                  <Box flexDirection="row" alignItems="center" gap={2} flexWrap="wrap">
                    {event.tags.map((t) => (
                      <Tag key={t} size="sm">{t}</Tag>
                    ))}
                  </Box>
                ) : null}

                {/* Speakers */}
                {event.speakers.length > 0 ? (
                  <Box gap={3}>
                    <Text variant="bodyStrong">Speakers</Text>
                    {event.speakers.map((s) => (
                      <Box key={s.name} flexDirection="row" alignItems="center" gap={3}>
                        <CircleAvatar size={40} name={s.name} />
                        <Box flex={1}>
                          <Text variant="bodyStrong" numberOfLines={1}>{s.name}</Text>
                          {s.role ? <Text variant="caption" color="textMuted" numberOfLines={1}>{s.role}</Text> : null}
                        </Box>
                        <Tag size="sm" selected>Speaker</Tag>
                      </Box>
                    ))}
                  </Box>
                ) : null}

                {/* Guidelines */}
                {event.guidelines.length > 0 ? (
                  <Box gap={2}>
                    <Text variant="bodyStrong">Event guidelines</Text>
                    {event.guidelines.map((g, i) => (
                      <Box key={g} flexDirection="row" gap={2}>
                        <Text variant="label" color="textMuted">{i + 1}.</Text>
                        <Text variant="body" color="text" style={{ flex: 1, fontSize: 14, lineHeight: 20 }}>{g}</Text>
                      </Box>
                    ))}
                  </Box>
                ) : null}

                <Box height={16} />
              </Box>
            </ScrollView>

            {/* Pinned RSVP bar */}
            <Box
              paddingHorizontal={4}
              paddingTop={3}
              borderTopWidth={1}
              borderColor="border"
              backgroundColor="bg"
            >
              <SafeAreaView edges={['bottom']}>
                <Box gap={2} paddingBottom={3}>
                  {event.canEdit ? (
                    <Button
                      variant="outline"
                      color="neutral"
                      size={3}
                      leading={<Icon name="edit" size="sm" color="text" />}
                      onPress={() => router.push({ pathname: '/event/edit/[id]', params: { id: eid } })}
                    >
                      Edit Event
                    </Button>
                  ) : null}
                  {isPast ? (
                    <Box alignItems="center">
                      <Text variant="label" color="textMuted">This event has ended.</Text>
                    </Box>
                  ) : (
                    <>
                      <Button
                        variant={event.isAttending ? 'soft' : 'solid'}
                        color={event.isAttending ? 'neutral' : 'accent'}
                        size={3}
                        loading={working}
                        disabled={isFull}
                        onPress={onToggleRsvp}
                      >
                        {event.isAttending ? 'Withdraw' : isFull ? 'Event full' : 'Attend'}
                      </Button>
                      {event.isAttending ? (
                        <Text variant="caption" color="successText" style={{ textAlign: 'center' }}>
                          You&apos;re attending this event
                        </Text>
                      ) : null}
                    </>
                  )}
                </Box>
              </SafeAreaView>
            </Box>
          </>
        )}

        <ReportSheet
          visible={reporting}
          title="Report event"
          onClose={() => setReporting(false)}
          onSubmit={async (reason, detail) => {
            await report(eid, reason, detail);
            Alert.alert('Report sent', 'Thanks — our team will take a look.');
          }}
        />
      </SafeAreaView>
    </Box>
  );
}
