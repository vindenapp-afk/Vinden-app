import { useState } from "react";
import {
  Linking,
  Platform,
  Pressable,
  ScrollView,
  Share,
  View,
} from "react-native";
import { Text } from "@hatch/ui";
import { router } from "expo-router";
import * as Clipboard from "expo-clipboard";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useApi } from "@hatch/api";
import {
  calendarIcs,
  EVENT_CATEGORY_LABELS,
  EVENT_TYPE_LABELS,
} from "../../services/events";
import {
  useEvent,
  useEventActions,
  useEventAttendees,
  usePublishEvent,
} from "../../services/events.hooks";
import { QueryBoundary } from "../../components/QueryBoundary";
import { BottomSheet } from "../../components/BottomSheet";
import { FIcon } from "../../components/FIcon";
import { CommunityReasonSheet } from "../communities/CommunityReasonSheet";
import { Notice } from "../communities/communityUi";
import { CircleAvatar } from "../home/homeUi";
import {
  AttendeeAvatars,
  C,
  EventPoster,
  EventNavigation,
  GlyphButton,
  Label,
  Pill,
  personName,
} from "./eventUi";

function Attendees({ id }: { id: string }) {
  const { data, hasNextPage, fetchNextPage, isFetchingNextPage } =
    useEventAttendees(id);
  return (
    <ScrollView contentContainerStyle={{ gap: 16, padding: 16 }}>
      {data.attendees.length ? (
        data.attendees.map((p: any) => (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={"View " + personName(p)}
            key={p.id}
            onPress={() => {
              if (p.username) router.push("/profile/" + p.username);
            }}
            style={{ flexDirection: "row", gap: 12, alignItems: "center" }}
          >
            <CircleAvatar uri={p.avatarUrl} name={personName(p)} size={40} />
            <View style={{ flex: 1 }}>
              <Label>{personName(p)}</Label>
              <Text style={{ fontSize: 14, color: C.muted }}>{p.headline}</Text>
            </View>
          </Pressable>
        ))
      ) : (
        <Text>No attendees yet.</Text>
      )}
      {hasNextPage ? (
        <Pill
          label={isFetchingNextPage ? "Loading…" : "Load more attendees"}
          disabled={isFetchingNextPage}
          onPress={() => fetchNextPage()}
        />
      ) : null}
    </ScrollView>
  );
}
function EventView({ id }: { id: string }) {
  const { data: event } = useEvent(id);
  const { rsvp, withdraw, toggleSave, report, cancel } = useEventActions(id);
  const publish = usePublishEvent(id);
  const client = useApi();
  const insets = useSafeAreaInsets();
  const [options, setOptions] = useState(false);
  const [attendees, setAttendees] = useState(false);
  const [reporting, setReporting] = useState(false);
  const [confirm, setConfirm] = useState<"withdraw" | "cancel" | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [calendarBusy, setCalendarBusy] = useState(false);
  const busy =
    rsvp.isPending ||
    withdraw.isPending ||
    toggleSave.isPending ||
    cancel.isPending ||
    publish.isPending;
  const closed = ["cancelled", "past", "draft"].includes(event.status);
  const run = async (action: () => Promise<unknown>, success: string) => {
    setError("");
    setNote("");
    try {
      await action();
      setNote(success);
      setConfirm(null);
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Could not complete this action.",
      );
    }
  };
  const share = async () => {
    const url =
      Platform.OS === "web"
        ? globalThis.location.origin + "/events/" + id
        : "hatch://events/" + id;
    try {
      if (Platform.OS === "web") {
        await Clipboard.setStringAsync(url);
        setNote("Event link copied.");
      } else await Share.share({ message: event.title + " " + url });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not share event.");
    }
  };
  const calendar = async () => {
    setCalendarBusy(true);
    setError("");
    try {
      const text = await calendarIcs(client, id);
      if (Platform.OS === "web") {
        const url = URL.createObjectURL(
          new Blob([text], { type: "text/calendar" }),
        );
        const link = document.createElement("a");
        link.href = url;
        link.download = "hatch-event.ics";
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        setNote("Calendar file downloaded.");
      } else {
        await Share.share({ message: text, title: event.title });
        setNote("Calendar details shared.");
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not export calendar.");
    } finally {
      setCalendarBusy(false);
    }
  };
  const actionLabel = event.isAttending
    ? "Withdraw"
    : event.status === "cancelled"
      ? "Event cancelled"
      : event.status === "past"
        ? "Event ended"
        : event.status === "draft"
          ? "Draft event"
          : event.isFull
            ? "Event full"
            : "Attend Event";
  const info = [
    { label: "Language", value: event.language },
    { label: "Duration", value: event.durationLabel },
    { label: "Category", value: EVENT_CATEGORY_LABELS[event.category] },
    { label: "Event type", value: EVENT_TYPE_LABELS[event.eventType] },
    { label: "Price", value: event.isFree ? "Free" : "Paid" },
    { label: "Venue", value: event.venue },
  ];
  return (
    <View style={{ flex: 1, backgroundColor: "#fff", paddingTop: insets.top }}>
      <View
        style={{
          height: 41,
          paddingHorizontal: 16,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
        }}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Back"
          onPress={() =>
            router.canGoBack() ? router.back() : router.replace("/events")
          }
        >
          <FIcon name="arrowLeft" size={26} color={C.dark} />
        </Pressable>
        <View style={{ flexDirection: "row", gap: 16 }}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Share event"
            onPress={share}
          >
            <FIcon name="eventShare" size={24} color={C.dark} />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Event options"
            onPress={() => setOptions(true)}
          >
            <FIcon name="dots" size={24} color={C.dark} />
          </Pressable>
        </View>
      </View>
      <ScrollView
        contentContainerStyle={{
          padding: 16,
          paddingBottom: insets.bottom + 32,
          gap: 24,
        }}
      >
        <View style={{ borderRadius: 12, overflow: "hidden" }}>
          <EventPoster event={event} />
        </View>
        <Label size={24}>{event.title}</Label>
        {error ? <Notice message={error} error /> : null}
        {note ? <Notice message={note} /> : null}
        <View
          style={{
            borderWidth: 1,
            borderColor: C.line,
            borderRadius: 12,
            paddingHorizontal: 16,
          }}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Add to calendar"
            disabled={calendarBusy}
            onPress={calendar}
            style={{
              paddingVertical: 16,
              flexDirection: "row",
              gap: 12,
              alignItems: "center",
              borderBottomWidth: 1,
              borderBottomColor: C.line,
            }}
          >
            <FIcon name="eventCalendar" size={24} color={C.dark} />
            <View style={{ flex: 1 }}>
              <Text
                style={{
                  fontSize: 14,
                  fontFamily: "Graphik-Medium",
                  lineHeight: 22,
                }}
              >
                {calendarBusy ? "Preparing calendar…" : event.fullDateTime}
              </Text>
              <Text style={{ fontSize: 12, color: C.muted }}>
                {event.timezone}
              </Text>
            </View>
            <Text>→</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Open event venue"
            disabled={!event.meetingUrl || event.status === "cancelled"}
            onPress={() => run(() => Linking.openURL(event.meetingUrl), "")}
            style={{
              paddingVertical: 16,
              flexDirection: "row",
              gap: 12,
              alignItems: "center",
            }}
          >
            <FIcon name="location" size={24} color={C.blue} />
            <Text
              style={{ flex: 1, fontSize: 14, fontFamily: "Graphik-Medium" }}
            >
              {event.venue}
            </Text>
            {event.meetingUrl ? <Text>→</Text> : null}
          </Pressable>
        </View>
        <View style={{ gap: 12 }}>
          <Label>Attendees</Label>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="View attendees"
            onPress={() => setAttendees(true)}
            style={{ flexDirection: "row", alignItems: "center", gap: 8 }}
          >
            <AttendeeAvatars people={event.attendeePreview} />
            <Text style={{ fontSize: 24, fontFamily: "Graphik-Medium" }}>
              {event.attendeeCount}
            </Text>
            {event.capacity != null ? (
              <Text style={{ fontSize: 14 }}> / {event.capacity}</Text>
            ) : null}
            <Text
              style={{
                flex: 1,
                textAlign: "right",
                color: C.muted,
                fontSize: 14,
              }}
            >
              {event.seatsLabel}
            </Text>
          </Pressable>
        </View>
        <View style={{ gap: 12 }}>
          <Label>Post by</Label>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <CircleAvatar
              uri={event.hostAvatarUrl}
              name={event.hostName}
              size={24}
            />
            <Pressable
              onPress={() => {
                if (event.hostUsername)
                  router.push("/profile/" + event.hostUsername);
              }}
            >
              <Text style={{ fontSize: 14, color: C.blueText }}>
                {event.hostUsername ? "@" + event.hostUsername : event.hostName}
              </Text>
            </Pressable>
            {event.communityId ? (
              <Pressable
                style={{ flexShrink: 1 }}
                onPress={() => router.push("/community/" + event.communityId)}
              >
                <Text style={{ fontSize: 14 }}>
                  posted on{" "}
                  <Text style={{ color: C.blueText }}>
                    {event.communityName || "Community"}
                  </Text>
                </Text>
              </Pressable>
            ) : null}
          </View>
        </View>
        {event.description ? (
          <View style={{ gap: 12 }}>
            <Label>About</Label>
            <Text
              numberOfLines={expanded ? undefined : 3}
              style={{ fontSize: 14, lineHeight: 22, color: C.dark }}
            >
              {event.description}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={expanded ? "Read less" : "Read more"}
              onPress={() => setExpanded(!expanded)}
            >
              <Text
                style={{
                  fontSize: 14,
                  fontFamily: "Graphik-Medium",
                  textAlign: "right",
                }}
              >
                {expanded ? "Read less ↑" : "Read more ↓"}
              </Text>
            </Pressable>
          </View>
        ) : null}
        <View style={{ gap: 16 }}>
          {info
            .filter((i) => i.value)
            .map((i) => (
              <View
                key={i.label}
                style={{ flexDirection: "row", alignItems: "center", gap: 12 }}
              >
                <View
                  style={{
                    width: 40,
                    height: 40,
                    borderRadius: 20,
                    backgroundColor: C.gray,
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <FIcon name="eventInfo" size={18} color={C.muted} />
                </View>
                <View>
                  <Text
                    style={{ fontSize: 14, color: C.muted, lineHeight: 20 }}
                  >
                    {i.label}
                  </Text>
                  <Text
                    style={{
                      fontSize: 14,
                      fontFamily: "Graphik-Medium",
                      lineHeight: 20,
                    }}
                  >
                    {i.value}
                  </Text>
                </View>
              </View>
            ))}
        </View>
        {event.speakers.length ? (
          <View style={{ gap: 12 }}>
            <Label>Guest</Label>
            {event.speakers.map((s: any, i: number) => (
              <View
                key={i}
                style={{
                  padding: 12,
                  borderWidth: 1,
                  borderColor: C.line,
                  borderRadius: 8,
                  flexDirection: "row",
                  gap: 12,
                  alignItems: "center",
                }}
              >
                <CircleAvatar name={s.name} size={40} />
                <View style={{ flex: 1 }}>
                  <Label>{s.name}</Label>
                  <Text style={{ fontSize: 13, color: C.muted }}>{s.role}</Text>
                  {s.intro ? (
                    <Text style={{ fontSize: 13, color: C.muted }}>
                      {s.intro}
                    </Text>
                  ) : null}
                </View>
                <View
                  style={{
                    borderRadius: 16,
                    backgroundColor: "#e4f3ff",
                    paddingHorizontal: 8,
                    paddingVertical: 4,
                  }}
                >
                  <Text style={{ fontSize: 12, color: "#2c588e" }}>
                    Speaker
                  </Text>
                </View>
              </View>
            ))}
          </View>
        ) : null}
        {event.tags.length ? (
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {event.tags.map((tag: string) => (
              <Text
                key={tag}
                style={{
                  backgroundColor: C.gray,
                  borderRadius: 16,
                  paddingHorizontal: 12,
                  paddingVertical: 6,
                  fontSize: 14,
                }}
              >
                {tag}
              </Text>
            ))}
          </View>
        ) : null}
        {event.guidelines.length ? (
          <View style={{ gap: 12 }}>
            <Label>Event Guidelines</Label>
            {event.guidelines.map((g: string, i: number) => (
              <View key={i} style={{ flexDirection: "row", gap: 8 }}>
                <Text
                  style={{
                    backgroundColor: C.gray,
                    borderRadius: 16,
                    width: 20,
                    height: 20,
                    textAlign: "center",
                    color: C.muted,
                    fontSize: 12,
                  }}
                >
                  {i + 1}
                </Text>
                <Text style={{ flex: 1, fontSize: 14, lineHeight: 22 }}>
                  {g}
                </Text>
              </View>
            ))}
          </View>
        ) : null}
        <View style={{ gap: 12 }}>
          {event.canEdit && event.status === "draft" ? (
            <Pill
              label="Publish Event"
              disabled={busy}
              onPress={() =>
                run(() => publish.mutateAsync(), "Event published.")
              }
            />
          ) : null}
          {event.canEdit ? (
            <Pill
              label="Edit Event"
              tone="gray"
              disabled={busy}
              onPress={() => router.push("/events/" + id + "/edit")}
            />
          ) : null}
          <Pill
            label={busy ? "Please wait…" : actionLabel}
            tone={event.isAttending ? "red" : "blue"}
            disabled={busy || closed || (!event.isAttending && event.isFull)}
            onPress={() =>
              event.isAttending
                ? setConfirm("withdraw")
                : run(() => rsvp.mutateAsync(), "You’re attending this event.")
            }
          />
          {event.isAttending ? (
            <Text
              style={{ textAlign: "center", fontSize: 14, color: C.blueText }}
            >
              You’re attending this event
            </Text>
          ) : null}
        </View>
      </ScrollView>
      <EventNavigation />
      <BottomSheet visible={options} onClose={() => setOptions(false)}>
        <View style={{ padding: 16, gap: 16 }}>
          <Label size={20}>Event options</Label>
          <Pill
            label={event.isSaved ? "Unsave Event" : "Save Event"}
            tone="gray"
            disabled={busy}
            onPress={() => {
              setOptions(false);
              run(
                () => toggleSave.mutateAsync(),
                event.isSaved ? "Event removed from saved." : "Event saved.",
              );
            }}
          />
          <Pill
            label="Report Event"
            tone="gray"
            onPress={() => {
              setOptions(false);
              setReporting(true);
            }}
          />
          {event.canEdit && !closed ? (
            <Pill
              label="Cancel Event"
              tone="red"
              onPress={() => {
                setOptions(false);
                setConfirm("cancel");
              }}
            />
          ) : null}
          <Pill label="Close" tone="gray" onPress={() => setOptions(false)} />
        </View>
      </BottomSheet>
      <BottomSheet
        visible={!!confirm}
        onClose={() => {
          if (!busy) setConfirm(null);
        }}
      >
        <View style={{ padding: 16, gap: 16 }}>
          <Label size={20}>
            {confirm === "cancel"
              ? "Cancel this event?"
              : "Withdraw from this event?"}
          </Label>
          <Text style={{ fontSize: 14, color: C.muted }}>
            {confirm === "cancel"
              ? "Attendees will see this event as cancelled."
              : "Your place will become available to someone else."}
          </Text>
          {error ? <Notice message={error} error /> : null}
          <Pill
            label={
              busy
                ? "Please wait…"
                : confirm === "cancel"
                  ? "Confirm cancellation"
                  : "Confirm withdrawal"
            }
            tone="red"
            disabled={busy}
            onPress={() =>
              run(
                () =>
                  confirm === "cancel"
                    ? cancel.mutateAsync()
                    : withdraw.mutateAsync(),
                confirm === "cancel"
                  ? "Event cancelled."
                  : "You’ve withdrawn from this event.",
              )
            }
          />
          <Pill
            label="Keep Event"
            tone="gray"
            disabled={busy}
            onPress={() => setConfirm(null)}
          />
        </View>
      </BottomSheet>
      {reporting ? (
        <CommunityReasonSheet
          mode="report"
          busy={report.isPending}
          error={
            report.error instanceof Error ? report.error.message : undefined
          }
          onClose={() => {
            report.reset();
            setReporting(false);
          }}
          onSubmit={async (reason, detail) => {
            try {
              await report.mutateAsync({ reason, detail });
              setReporting(false);
              setNote("Event reported.");
            } catch {}
          }}
        />
      ) : null}
      <BottomSheet visible={attendees} onClose={() => setAttendees(false)}>
        <View style={{ padding: 16 }}>
          <Label size={20}>Attendees</Label>
        </View>
        {attendees ? (
          <QueryBoundary>
            <Attendees id={id} />
          </QueryBoundary>
        ) : null}
      </BottomSheet>
    </View>
  );
}
export default function EventDetailScreen({ id }: { id: string }) {
  return (
    <View style={{ flex: 1, backgroundColor: "#fff" }}>
      <QueryBoundary key={id}>
        <EventView id={id} />
      </QueryBoundary>
    </View>
  );
}
