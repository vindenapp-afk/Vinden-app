import { BottomSheet } from "../../components/BottomSheet";
import { useState } from "react";
import { Image, Pressable, ScrollView, View } from "react-native";
import { router } from "expo-router";
import { Text } from "@hatch/ui";
import { useCreateEvent, useUpdateEvent } from "../../services/events.hooks";
import { useMediaUpload } from "../../services/media.hooks";
import {
  localTimezone,
  EVENT_CATEGORIES,
  EVENT_CATEGORY_LABELS,
  EVENT_TYPES,
  EVENT_TYPE_LABELS,
} from "../../services/events";
import { pickImage, type PickedImage } from "../../utils/pickImage";
import { C, Chips, Field, Header, Label, Notice, Pill } from "./communityUi";
import { FIcon } from "../../components/FIcon";
export default function CommunityEventScreen({
  id,
  initial,
}: {
  id?: string;
  initial?: any;
}) {
  const create = useCreateEvent();
  const update = useUpdateEvent(initial?.id || "");
  const upload = useMediaUpload();
  const localDate = (iso?: string) => {
    if (!iso) return "";
    const d = new Date(iso);
    return new Date(d.getTime() - d.getTimezoneOffset() * 60000)
      .toISOString()
      .slice(0, 16)
      .replace("T", " ");
  };
  const [title, setTitle] = useState(initial?.title || "");
  const [dateOpen, setDateOpen] = useState(false);
  const [start, setStart] = useState(localDate(initial?.startAtISO));
  const [end, setEnd] = useState(localDate(initial?.endAtISO));
  const [venue, setVenue] = useState(
    initial?.meetingUrl || initial?.venue || "",
  );
  const [description, setDescription] = useState(initial?.description || "");
  const [language, setLanguage] = useState(initial?.language || "English");
  const [capacity, setCapacity] = useState(
    initial?.capacity != null ? String(initial.capacity) : "",
  );
  const [category, setCategory] = useState(initial?.category || "design");
  const [eventType, setEventType] = useState(initial?.eventType || "workshop");
  const [priceType, setPriceType] = useState(initial?.priceType || "free");
  const [tags, setTags] = useState(initial?.tags?.join(", ") || "");
  const firstSpeaker = initial?.speakers?.[0];
  const [speaker, setSpeaker] = useState(firstSpeaker?.name || "");
  const [company, setCompany] = useState(firstSpeaker?.company || "");
  const [designation, setDesignation] = useState(
    firstSpeaker?.designation || "",
  );
  const [intro, setIntro] = useState(firstSpeaker?.intro || "");
  const [guidelines, setGuidelines] = useState<string[]>(
    initial?.guidelines?.length ? initial.guidelines : [""],
  );
  const [poster, setPoster] = useState<PickedImage | null>(null);
  const [posterId, setPosterId] = useState<string | undefined>(
    initial?.posterMediaId || undefined,
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const submit = async (status: "draft" | "published") => {
    if (busy) return;
    setError("");
    const a = new Date(start.replace(" ", "T")),
      b = new Date(end.replace(" ", "T"));
    if (
      !title.trim() ||
      !venue.trim() ||
      !Number.isFinite(a.getTime()) ||
      !Number.isFinite(b.getTime()) ||
      (!initial && a.getTime() <= Date.now()) ||
      b <= a
    ) {
      setError(
        "Add a title and venue, then enter a future start time and a later end time.",
      );
      return;
    }
    if (capacity && (!/^\d+$/.test(capacity) || Number(capacity) < 1)) {
      setError("Capacity must be a positive whole number.");
      return;
    }
    if (venue.startsWith("http") && !venue.startsWith("https://")) {
      setError("Meeting links must start with https://.");
      return;
    }
    setBusy(true);
    try {
      let mediaId = posterId;
      if (poster && !mediaId) {
        mediaId = (
          await upload.mutateAsync({ file: poster.blob, kind: "event_poster" })
        ).mediaId;
        setPosterId(mediaId);
      }
      const body = {
        title: title.trim(),
        description,
        startAt: a.toISOString(),
        endAt: b.toISOString(),
        timezone: initial?.timezone || localTimezone(),
        ...(venue.startsWith("https://")
          ? { meetingUrl: venue, ...(initial ? { venue: null } : {}) }
          : { venue, ...(initial ? { meetingUrl: null } : {}) }),
        language,
        category,
        eventType,
        priceType,
        ...(!initial ? { ...(id ? { communityId: id } : {}), status } : {}),
        ...(capacity
          ? { capacity: Number(capacity) }
          : initial
            ? { capacity: null }
            : {}),
        ...(mediaId ? { posterMediaId: mediaId } : {}),
        tags: tags
          .split(",")
          .map((v: string) => v.trim())
          .filter(Boolean)
          .slice(0, 10),
        speakers: speaker.trim()
          ? [
              { name: speaker.trim(), company, designation, intro },
              ...(initial?.speakers?.slice(1).map((s: any) => ({
                name: s.name,
                company: s.company,
                designation: s.designation,
                intro: s.intro,
              })) || []),
            ]
          : initial?.speakers?.slice(1).map((s: any) => ({
              name: s.name,
              company: s.company,
              designation: s.designation,
              intro: s.intro,
            })) || [],
        guidelines: guidelines.map((g) => g.trim()).filter(Boolean),
      };
      const result: any = initial
        ? await update.mutateAsync(body)
        : await create.mutateAsync(body);
      router.replace(
        initial
          ? `/events/${initial.id}`
          : status === "published"
            ? `/events/${result.eventId}`
            : id
              ? `/community/${id}`
              : `/events/${result.eventId}`,
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save event.");
    } finally {
      setBusy(false);
    }
  };
  const field = (
    label: string,
    value: string,
    set: (v: string) => void,
    placeholder: string,
    max = 120,
    multiline = false,
  ) => (
    <View style={{ gap: 10 }}>
      <Label>{label}</Label>
      <Field
        accessibilityLabel={label}
        value={value}
        onChangeText={set}
        placeholder={placeholder}
        maxLength={max}
        multiline={multiline}
        editable={!busy}
      />
    </View>
  );
  return (
    <View style={{ flex: 1, backgroundColor: "#fff" }}>
      <Header
        title={initial ? "Edit Event" : "New Event"}
        close
        right={
          <Pill
            label={busy ? "Saving…" : initial ? "Save" : "Post"}
            disabled={busy || !title.trim()}
            onPress={() => submit("published")}
          />
        }
      />
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingBottom: 24 }}
      >
        <View style={{ padding: 16, gap: 24 }}>
          {error ? <Notice message={error} error /> : null}
          {field("Event Title", title, setTitle, "e.g., Mastering Pitch Decks")}
          <View style={{ gap: 10 }}>
            <Label>Date &amp; Time</Label>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Choose date and time"
              onPress={() => setDateOpen(true)}
              style={{
                height: 40,
                borderWidth: 1,
                borderColor: C.line,
                borderRadius: 24,
                paddingHorizontal: 14,
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
              }}
            >
              <Text
                numberOfLines={1}
                style={{
                  flex: 1,
                  fontSize: 16,
                  color: start ? C.dark : C.muted,
                }}
              >
                {start
                  ? start + " – " + end
                  : "e.g., Wed, 29 Oct, 6:30 PM - 7:30 PM"}
              </Text>
              <FIcon name="events" size={16} color={C.muted} />
            </Pressable>
          </View>
          {field(
            "Venue",
            venue,
            setVenue,
            "Paste meeting URL or enter a venue",
            300,
          )}
          {field(
            "About",
            description,
            setDescription,
            "Max 1000 characters",
            1000,
            true,
          )}
          {field("Language", language, setLanguage, "English", 40)}
          {field("Capacity", capacity, setCapacity, "e.g., 40 seats", 6)}
        </View>
        <View
          style={{
            padding: 16,
            gap: 16,
            borderTopWidth: 1,
            borderTopColor: C.line,
          }}
        >
          <Label>Category/Tags</Label>
          <Chips
            options={EVENT_CATEGORIES.map((key) => ({
              key,
              label: EVENT_CATEGORY_LABELS[key],
            }))}
            selected={[category]}
            onSelect={setCategory}
          />
          {field("Tags", tags, setTags, "Separate tags with commas", 400)}
          <Label>Event type</Label>
          <Chips
            options={EVENT_TYPES.map((key) => ({
              key,
              label: EVENT_TYPE_LABELS[key],
            }))}
            selected={[eventType]}
            onSelect={setEventType}
          />
          <Label>Price</Label>
          <Chips
            options={[
              { key: "free", label: "Free" },
              { key: "paid", label: "Paid" },
            ]}
            selected={[priceType]}
            onSelect={setPriceType}
          />
        </View>
        <View
          style={{
            padding: 16,
            gap: 24,
            borderTopWidth: 1,
            borderTopColor: C.line,
          }}
        >
          <Label size={20}>Guest Speaker</Label>
          {field("Speaker Name", speaker, setSpeaker, "Speaker’s name", 80)}
          {field("Company", company, setCompany, "Company name", 80)}
          {field("Designation", designation, setDesignation, "Designation", 80)}
          {field("Intro", intro, setIntro, "Max 100 characters", 100, true)}
        </View>
        <View
          style={{
            padding: 16,
            gap: 16,
            borderTopWidth: 1,
            borderTopColor: C.line,
          }}
        >
          <Label size={20}>Guidelines</Label>
          {guidelines.map((g, i) => (
            <View key={i}>
              {field(
                "Guideline " + (i + 1),
                g,
                (v) =>
                  setGuidelines(guidelines.map((x, j) => (j === i ? v : x))),
                "Max 100 characters",
                100,
                true,
              )}
            </View>
          ))}
          {guidelines.length < 10 ? (
            <Pill
              label="+ Add Guideline"
              tone="soft"
              onPress={() => setGuidelines([...guidelines, ""])}
            />
          ) : null}
        </View>
        <View
          style={{
            padding: 16,
            gap: 16,
            borderTopWidth: 1,
            borderTopColor: C.line,
          }}
        >
          <Label size={20}>Upload Event Poster</Label>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Upload event poster"
            disabled={busy}
            onPress={async () => {
              try {
                const p = await pickImage();
                if (p) {
                  setPoster(p);
                  setPosterId(undefined);
                }
              } catch (e) {
                setError(
                  e instanceof Error ? e.message : "Could not select image.",
                );
              }
            }}
            style={{
              height: 320,
              borderWidth: 1,
              borderColor: C.line,
              borderRadius: 12,
              backgroundColor: C.gray,
              alignItems: "center",
              justifyContent: "center",
              overflow: "hidden",
            }}
          >
            {poster ? (
              <Image
                source={{ uri: poster.uri }}
                style={{ width: "100%", height: "100%" }}
                resizeMode="cover"
              />
            ) : (
              <FIcon name="image" size={48} color={C.blue} />
            )}
          </Pressable>
        </View>
        {!initial ? (
          <View style={{ padding: 16 }}>
            <Pill
              label="Save as Draft"
              tone="gray"
              disabled={busy || !title.trim()}
              onPress={() => submit("draft")}
            />
          </View>
        ) : null}
      </ScrollView>
      <BottomSheet visible={dateOpen} onClose={() => setDateOpen(false)}>
        <View style={{ padding: 16, gap: 16 }}>
          <Label size={20}>Date &amp; Time</Label>
          {field("Start Date & Time", start, setStart, "YYYY-MM-DD HH:mm", 16)}
          {field("End Date & Time", end, setEnd, "YYYY-MM-DD HH:mm", 16)}
          <Text style={{ fontSize: 13, color: C.muted }}>
            Times are in {localTimezone()}.
          </Text>
          <Pill label="Done" onPress={() => setDateOpen(false)} />
        </View>
      </BottomSheet>
    </View>
  );
}
