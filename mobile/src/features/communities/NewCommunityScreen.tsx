import { CommunityMemberSummary } from "./CommunityMembersScreen";
import { useEffect, useState, type ReactNode } from "react";
import {
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  View,
} from "react-native";
import { router } from "expo-router";
import { Text } from "@hatch/ui";
import {
  useCreateCommunity,
  useCommunityAdmin,
  useCommunity,
} from "../../services/communities.hooks";
import {
  COMMUNITY_CATEGORIES,
  POSTING_ACCESS_OPTIONS,
  VISIBILITY_OPTIONS,
} from "../../services/communities";
import { useMediaUpload } from "../../services/media.hooks";
import { useAuth } from "../../state/AuthProvider";
import { pickImage, type PickedImage } from "../../utils/pickImage";
import { QueryBoundary } from "../../components/QueryBoundary";
import { FIcon } from "../../components/FIcon";
import {
  C,
  Chips,
  CommunityAvatar,
  Field,
  Header,
  Label,
  MemberRow,
  Notice,
  Pill,
  RoleBadge,
  SearchField,
} from "./communityUi";
import { loadCommunityDraft, saveCommunityDraft } from "./communityDraft";
export function CommunityForm({
  initial,
  id,
  headerExtra,
}: {
  initial?: any;
  id?: string;
  headerExtra?: ReactNode;
}) {
  const { user } = useAuth();
  const create = useCreateCommunity();
  const admin = useCommunityAdmin(id || "");
  const upload = useMediaUpload();
  const [name, setName] = useState(initial?.name || "");
  const [description, setDescription] = useState(initial?.description || "");
  const [categories, setCategories] = useState<string[]>(
    initial?.tags?.length
      ? initial.tags
      : initial?.category
        ? [initial.category]
        : [],
  );
  const [visibility, setVisibility] = useState(initial?.visibility || "public");
  const [posting, setPosting] = useState(initial?.whoCanPost || "everyone");
  const [guidelines, setGuidelines] = useState<string[]>(
    initial?.guidelines?.length ? initial.guidelines : [""],
  );
  const [events, setEvents] = useState(initial?.eventsEnabled ?? true);
  const [eventAccess, setEventAccess] = useState(
    initial?.eventAccess || "everyone",
  );
  const [discussions, setDiscussions] = useState(
    initial?.discussionsEnabled ?? true,
  );
  const [discussionAccess, setDiscussionAccess] = useState(
    initial?.discussionAccess || "everyone",
  );
  const [search, setSearch] = useState("");
  const [photo, setPhoto] = useState<PickedImage | null>(null);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [hasDraft, setHasDraft] = useState(false);
  useEffect(() => {
    if (!id)
      loadCommunityDraft()
        .then((d) => setHasDraft(!!d))
        .catch(() => {});
  }, [id]);
  const choose = async () => {
    try {
      const p = await pickImage();
      if (p) setPhoto(p);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not choose image.");
    }
  };
  const restore = async () => {
    const d = await loadCommunityDraft();
    if (d) {
      setName(d.name);
      setDescription(d.description);
      setCategories(d.categories);
      setVisibility(d.visibility);
      setPosting(d.posting);
      setGuidelines(d.guidelines);
      setEvents(d.events);
      setEventAccess(d.eventAccess);
      setDiscussions(d.discussions);
      setDiscussionAccess(d.discussionAccess);
      setNote("Draft restored.");
    }
  };
  const submit = async () => {
    if (busy || !name.trim()) return;
    setBusy(true);
    setError("");
    try {
      let profileMediaId;
      if (photo)
        profileMediaId = (
          await upload.mutateAsync({ file: photo.blob, kind: "community_icon" })
        ).mediaId;
      const body = {
        name: name.trim(),
        description: description.trim(),
        category: categories[0],
        visibility,
        postingAccess: posting,
        eventsEnabled: events,
        eventAccess,
        discussionsEnabled: discussions,
        discussionAccess,
        ...(profileMediaId ? { profileMediaId } : {}),
      };
      if (id) {
        await admin.update.mutateAsync(body);
        await admin.saveTags.mutateAsync(categories);
        await admin.saveGuidelines.mutateAsync(
          guidelines.map((g) => g.trim()).filter(Boolean),
        );
        router.replace(`/community/${id}`);
      } else {
        const result: any = await create.mutateAsync({
          ...body,
          tags: categories,
          guidelines: guidelines.map((g) => g.trim()).filter(Boolean),
        });
        router.replace(`/community/${result.communityId}`);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save community.");
    } finally {
      setBusy(false);
    }
  };
  const options = (values: string[]) =>
    values.map((key) => ({ key, label: key }));
  const check = (label: string, value: boolean, set: (v: boolean) => void) => (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked: value }}
      aria-checked={value}
      onPress={() => set(!value)}
      style={{ flexDirection: "row", alignItems: "center", gap: 12 }}
    >
      <View
        style={{
          width: 20,
          height: 20,
          borderRadius: 4,
          borderWidth: 1,
          borderColor: value ? C.blue : C.line,
          backgroundColor: value ? C.blue : "#fff",
          alignItems: "center",
        }}
      >
        {value ? <Text style={{ color: "#fff" }}>✓</Text> : null}
      </View>
      <Label>{label}</Label>
    </Pressable>
  );
  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      style={{ flex: 1, backgroundColor: "#fff" }}
    >
      <Header
        title={id ? initial.name : "New Community"}
        close
        right={
          <Pill
            label={busy ? "Saving…" : id ? "Save" : "Build"}
            disabled={busy || !name.trim()}
            onPress={submit}
          />
        }
      />
      {headerExtra}
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingBottom: 32 }}
      >
        <View style={{ padding: 16, gap: 24 }}>
          {error ? <Notice message={error} error /> : null}
          {note ? <Notice message={note} /> : null}
          {!id && hasDraft ? (
            <Pill label="Restore draft" tone="gray" onPress={restore} />
          ) : null}
          <View style={{ gap: 10 }}>
            <Label>Community Name</Label>
            <Field
              accessibilityLabel="Community Name"
              placeholder="Keep it short and specific"
              value={name}
              onChangeText={setName}
              maxLength={120}
            />
            <Text
              style={{
                textAlign: "right",
                fontSize: 12,
                lineHeight: 18,
                color: C.muted,
              }}
            >
              {name.length}/120
            </Text>
          </View>
          <View style={{ gap: 12 }}>
            <Label>Category</Label>
            <SearchField
              label="Search categories"
              value={search}
              onChangeText={setSearch}
            />
            <Chips
              options={options(
                COMMUNITY_CATEGORIES.filter((c) =>
                  c.toLowerCase().includes(search.toLowerCase()),
                ),
              )}
              selected={categories}
              onSelect={(c) =>
                setCategories(
                  categories.includes(c)
                    ? categories.filter((v) => v !== c)
                    : categories.length < 2
                      ? [...categories, c]
                      : categories,
                )
              }
            />
          </View>
          <View style={{ gap: 12 }}>
            <Label>Profile Icon</Label>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Upload profile icon"
              onPress={choose}
              style={{ alignSelf: "flex-start" }}
            >
              {photo ? (
                <Image
                  source={{ uri: photo.uri }}
                  style={{ width: 64, height: 64, borderRadius: 32 }}
                />
              ) : (
                <CommunityAvatar
                  community={{
                    ...initial,
                    name: name || "Pi",
                    coverColor: "#e1e2e7",
                  }}
                />
              )}
              <View
                style={{
                  position: "absolute",
                  right: 0,
                  bottom: 0,
                  width: 24,
                  height: 24,
                  borderRadius: 12,
                  backgroundColor: C.chipBlueBg,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <FIcon name="image" size={14} color={C.blue} />
              </View>
            </Pressable>
          </View>
          <View style={{ gap: 10 }}>
            <Label>Description</Label>
            <Field
              accessibilityLabel="Description"
              multiline
              placeholder="Describe the purpose, audience, and value"
              value={description}
              onChangeText={setDescription}
              maxLength={1500}
            />
            <Text style={{ textAlign: "right", fontSize: 12, color: C.muted }}>
              {description.length}/1500
            </Text>
          </View>
        </View>
        <View
          style={{
            padding: 16,
            gap: 24,
            borderTopWidth: 1,
            borderTopColor: C.line,
          }}
        >
          <View style={{ gap: 12 }}>
            <Label>Posting Access</Label>
            <Chips
              options={POSTING_ACCESS_OPTIONS}
              selected={[posting]}
              onSelect={setPosting}
            />
          </View>
          <View style={{ gap: 12 }}>
            <Label>Visibility</Label>
            <Chips
              options={VISIBILITY_OPTIONS}
              selected={[visibility]}
              onSelect={setVisibility}
            />
          </View>
        </View>
        <View
          style={{
            padding: 16,
            gap: 16,
            borderTopWidth: 1,
            borderTopColor: C.line,
          }}
        >
          {!id ? <Label size={20}>Roles</Label> : null}
          {id ? (
            <QueryBoundary>
              <CommunityMemberSummary id={id} />
            </QueryBoundary>
          ) : (
            <MemberRow
              member={{
                name:
                  [user?.firstName, user?.lastName].filter(Boolean).join(" ") +
                  " (Me)",
                avatarUrl: user?.avatarUrl,
                roleLabel: "Admin",
              }}
              right={<RoleBadge role="admin" />}
            />
          )}
          <View
            style={{ flexDirection: "row", justifyContent: "space-between" }}
          >
            {!id ? <Label>Members</Label> : null}
            {id ? null : (
              <Text style={{ fontSize: 14, color: C.muted }}>
                Invite after creating
              </Text>
            )}
          </View>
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
          {guidelines.map((g, index) => (
            <View
              key={index}
              style={{ flexDirection: "row", gap: 12, alignItems: "center" }}
            >
              <Text style={{ color: C.muted }}>{index + 1}</Text>
              <View style={{ flex: 1 }}>
                <Field
                  accessibilityLabel={"Guideline " + (index + 1)}
                  multiline
                  maxLength={100}
                  placeholder="Max 100 characters"
                  value={g}
                  onChangeText={(v) =>
                    setGuidelines(
                      guidelines.map((x, i) => (i === index ? v : x)),
                    )
                  }
                />
              </View>
            </View>
          ))}
          {guidelines.length < 10 ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => setGuidelines([...guidelines, ""])}
            >
              <Text style={{ color: C.blue, fontSize: 14 }}>
                + Add Guideline
              </Text>
            </Pressable>
          ) : null}
        </View>
        <View
          style={{
            padding: 16,
            gap: 20,
            borderTopWidth: 1,
            borderTopColor: C.line,
          }}
        >
          <Label size={20}>Settings</Label>
          {check("Enable community events", events, setEvents)}
          {events ? (
            <>
              <Text style={{ fontSize: 16, color: C.dark }}>
                Who can create events?
              </Text>
              <Chips
                options={POSTING_ACCESS_OPTIONS.filter(
                  (o) => o.key !== "approved",
                )}
                selected={[eventAccess]}
                onSelect={setEventAccess}
              />
            </>
          ) : null}
          {check("Enable discussions", discussions, setDiscussions)}
          {discussions ? (
            <>
              <Text style={{ fontSize: 16, color: C.dark }}>
                Who is allowed to participate in discussions?
              </Text>
              <Chips
                options={POSTING_ACCESS_OPTIONS.filter(
                  (o) => o.key !== "approved",
                )}
                selected={[discussionAccess]}
                onSelect={setDiscussionAccess}
              />
            </>
          ) : null}
        </View>
        {!id ? (
          <View
            style={{ padding: 16, borderTopWidth: 1, borderTopColor: C.line }}
          >
            <Pill
              label="Save as Draft"
              tone="gray"
              disabled={busy}
              onPress={async () => {
                try {
                  await saveCommunityDraft({
                    name,
                    description,
                    categories,
                    visibility,
                    posting,
                    guidelines,
                    events,
                    eventAccess,
                    discussions,
                    discussionAccess,
                  });
                  setNote(
                    "Draft saved on this device. Photos can be added when you restore it.",
                  );
                } catch {
                  setError("Could not save draft on this device.");
                }
              }}
            />
          </View>
        ) : null}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
function EditForm({ id }: { id: string }) {
  const { data } = useCommunity(id);
  return data.myRole === "admin" ? (
    <CommunityForm id={id} initial={data} />
  ) : (
    <View style={{ padding: 16 }}>
      <Header title="Edit Community" />
      <Notice message="Only community admins can edit settings." />
    </View>
  );
}
export function EditCommunityScreen({ id }: { id: string }) {
  return (
    <QueryBoundary>
      <EditForm id={id} />
    </QueryBoundary>
  );
}
export default function NewCommunityScreen() {
  return <CommunityForm />;
}
