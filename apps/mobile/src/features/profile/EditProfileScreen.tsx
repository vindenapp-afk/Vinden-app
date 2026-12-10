import { useRef, useState } from "react";
import { Image, Pressable, ScrollView, View } from "react-native";
import { router } from "expo-router";
import { useAuth } from "../../state/AuthProvider";
import { QueryBoundary } from "../../components/QueryBoundary";
import { BottomSheet } from "../../components/BottomSheet";
import { useProfile, useProfileMutations } from "../../services/profile.hooks";
import { dateRange, EMPLOYMENT_LABELS } from "../../services/profile";
import { useMediaUpload } from "../../services/media.hooks";
import { pickImage } from "../../utils/pickImage";
import {
  C,
  Header,
  Label,
  Notice,
  Pill,
  Copy,
  Section,
  FormField,
  ProfileCover,
  ProfileChips,
  RecordLogo,
} from "./profileUi";
import { FIcon } from "../../components/FIcon";
const platforms = ["linkedin", "x", "instagram", "github"];
function Editor({ username }: { username: string }) {
  const { data } = useProfile(username),
    user = data.user,
    m = useProfileMutations(username),
    upload = useMediaUpload(),
    { refresh } = useAuth();
  const [headline, setHeadline] = useState(user.headline ?? ""),
    [pronouns, setPronouns] = useState(user.pronouns ?? ""),
    [location, setLocation] = useState(user.location ?? ""),
    [about, setAbout] = useState(user.aboutMe ?? ""),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false),
    [pendingPhoto, setPendingPhoto] = useState<{
      which: "avatar" | "cover";
      mediaId: string;
      cdnUrl: string | null;
    } | null>(null),
    [photoBusy, setPhotoBusy] = useState(false),
    [newPlatform, setNewPlatform] = useState(""),
    [newUrl, setNewUrl] = useState(""),
    [remove, setRemove] = useState<{
      type: "experience" | "education" | "link";
      id: string;
      label: string;
    } | null>(null);
  const lock = useRef(false);
  const [firstName, setFirstName] = useState(user.firstName ?? "");
  const [lastName, setLastName] = useState(user.lastName ?? "");
  const blocked = busy || photoBusy;
  const skills = (user.skills ?? [])
      .map((s: any) => (typeof s === "string" ? s : s.skill))
      .filter(Boolean),
    links = user.socialLinks ?? [],
    available = platforms.filter(
      (p) => !links.some((l: any) => l.platform === p),
    );
  function back() {
    if (!blocked)
      router.canGoBack() ? router.back() : router.replace("/profile");
  }
  async function save() {
    if (lock.current || blocked) return;
    if (!firstName.trim()) { setError("Enter your first name."); return; }
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      await m.update.mutateAsync({
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        headline: headline.trim(),
        pronouns: pronouns.trim(),
        location: location.trim(),
        aboutMe: about.trim(),
      });
      await refresh().catch(() => {});
      router.canGoBack() ? router.back() : router.replace("/profile");
    } catch (e: any) {
      setError(e.message || "Could not save your profile.");
    } finally {
      setBusy(false);
      lock.current = false;
    }
  }
  async function attachPhoto(p: {
    which: "avatar" | "cover";
    mediaId: string;
    cdnUrl: string | null;
  }) {
    if (p.which === "cover" && !p.cdnUrl)
      throw new Error("The cover upload is not available yet.");
    await m.update.mutateAsync(
      p.which === "avatar"
        ? { avatarMediaId: p.mediaId }
        : { coverImageUrl: p.cdnUrl },
    );
    setPendingPhoto(null);
    await refresh().catch(() => {});
  }
  async function photo(which: "avatar" | "cover") {
    if (blocked) return;
    setPhotoBusy(true);
    setError("");
    try {
      const file = await pickImage({
        aspect: which === "avatar" ? [1, 1] : [3, 1],
      });
      if (!file) return;
      const result = await upload.mutateAsync({
          file: file.blob,
          kind: which === "avatar" ? "avatar" : "cover_image",
        }),
        p = { ...result, which };
      setPendingPhoto(p);
      await attachPhoto(p);
    } catch (e: any) {
      setError(e.message || "Could not update your photo.");
    } finally {
      setPhotoBusy(false);
    }
  }
  async function retryPhoto() {
    if (!pendingPhoto || blocked) return;
    setPhotoBusy(true);
    setError("");
    try {
      await attachPhoto(pendingPhoto);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setPhotoBusy(false);
    }
  }
  async function addLink() {
    const platform = newPlatform || available[0],
      value = newUrl.trim();
    if (!platform || !value || m.addSocialLink.isPending) return;
    setError("");
    try {
      const url = /^https?:\/\//i.test(value) ? value : "https://" + value;
      const parsed = new URL(url);
      if (
        !parsed.hostname.includes(".") ||
        !["http:", "https:"].includes(parsed.protocol)
      )
        throw new Error("Enter a valid http or https profile URL.");
      await m.addSocialLink.mutateAsync({ platform, url });
      setNewUrl("");
      setNewPlatform("");
      setNotice("Social link added.");
    } catch (e: any) {
      setError(e.message || "Could not add the link.");
    }
  }
  async function confirmRemove() {
    if (!remove) return;
    setError("");
    try {
      if (remove.type === "experience")
        await m.deleteExperience.mutateAsync(remove.id);
      else if (remove.type === "education")
        await m.deleteEducation.mutateAsync(remove.id);
      else await m.deleteSocialLink.mutateAsync(remove.id);
      setRemove(null);
      setNotice("Removed from your profile.");
    } catch (e: any) {
      setError(e.message);
    }
  }
  const removing =
    m.deleteExperience.isPending ||
    m.deleteEducation.isPending ||
    m.deleteSocialLink.isPending;
  return (
    <View style={{ flex: 1, backgroundColor: "white" }}>
      <Header
        title="Edit Profile"
        fallback="/profile"
        right={
          <Pill
            label={busy ? "Saving…" : "Save"}
            disabled={blocked}
            onPress={save}
          />
        }
      />
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingBottom: 40 }}
      >
        <ProfileCover user={user}>
          <Pressable
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel="Change cover photo"
            disabled={blocked}
            onPress={() => photo("cover")}
            style={{
              position: "absolute",
              right: 16,
              top: 16,
              width: 32,
              height: 32,
              borderRadius: 16,
              backgroundColor: "white",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <FIcon name="edit" size={18} color={C.blue} />
          </Pressable>
        </ProfileCover>
        <Pressable
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel="Change profile photo"
          disabled={blocked}
          onPress={() => photo("avatar")}
          style={{
            position: "absolute",
            top: 104,
            left: 60,
            width: 24,
            height: 24,
            borderRadius: 12,
            backgroundColor: C.chipBlueBg,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <FIcon name="edit" size={14} color={C.blue} />
        </Pressable>
        <View style={{ padding: 16, paddingTop: 48, gap: 24 }}>
          <Notice message={photoBusy ? "Updating photo…" : notice} />
          <Notice message={error} error />
          {pendingPhoto && !photoBusy ? (
            <Pill
              label="Retry photo update"
              tone="soft"
              disabled={blocked}
              onPress={retryPhoto}
            />
          ) : null}
          <FormField
            label="First name"
            value={firstName}
            onChange={setFirstName}
            maxLength={100}
            editable={!blocked}
          />
          <FormField label="Last name" value={lastName} onChange={setLastName} maxLength={100} editable={!blocked} />
          <FormField
            label="Bio"
            value={headline}
            onChange={setHeadline}
            maxLength={100}
            multiline
            editable={!blocked}
          />
          <FormField
            label="Pronouns"
            value={pronouns}
            onChange={setPronouns}
            maxLength={50}
            editable={!blocked}
          />
          <FormField
            label="Location"
            value={location}
            onChange={setLocation}
            maxLength={100}
            editable={!blocked}
          />
          <View style={{ height: 1, backgroundColor: C.line }} />
          <FormField
            label="About Me"
            value={about}
            onChange={setAbout}
            maxLength={1500}
            multiline
            editable={!blocked}
          />
          <Section title="Experience">
            {(user.experiences ?? []).map((e: any) => (
              <View
                key={e.id}
                style={{
                  padding: 12,
                  borderRadius: 8,
                  borderWidth: 1,
                  borderColor: C.line,
                  gap: 8,
                }}
              >
                <View
                  style={{
                    flexDirection: "row",
                    justifyContent: "space-between",
                    gap: 12,
                  }}
                >
                  <RecordLogo name={e.company || e.jobTitle} />
                  <Pill
                    label="View details"
                    tone="soft"
                    disabled={blocked}
                    onPress={() =>
                      router.push(
                        ("/profile/edit/experience?id=" +
                          encodeURIComponent(e.id)) as any,
                      )
                    }
                  />
                </View>
                <Label>{e.jobTitle}</Label>
                <Copy>
                  {[e.company, EMPLOYMENT_LABELS[e.employmentType]]
                    .filter(Boolean)
                    .join(" · ")}
                </Copy>
                <Copy muted>
                  {dateRange(e.startDate, e.endDate, e.isCurrent)}
                </Copy>
                {e.location ? <Copy muted>{e.location}</Copy> : null}
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={"Remove experience " + e.jobTitle}
                  disabled={blocked}
                  onPress={() => {
                    setError("");
                    setRemove({
                      type: "experience",
                      id: e.id,
                      label: e.jobTitle,
                    });
                  }}
                >
                  <Copy muted>Remove experience</Copy>
                </Pressable>
              </View>
            ))}
            <Pill
              label="+ Add Experience"
              tone="soft"
              disabled={blocked}
              onPress={() => router.push("/profile/edit/experience")}
            />
          </Section>
          <Section title="Education">
            {(user.educations ?? []).map((e: any) => (
              <View
                key={e.id}
                style={{
                  padding: 12,
                  borderRadius: 8,
                  borderWidth: 1,
                  borderColor: C.line,
                  gap: 8,
                }}
              >
                <View
                  style={{
                    flexDirection: "row",
                    justifyContent: "space-between",
                    gap: 12,
                  }}
                >
                  <RecordLogo name={e.institution} />
                  <Pill
                    label="View details"
                    tone="soft"
                    disabled={blocked}
                    onPress={() =>
                      router.push(
                        ("/profile/edit/education?id=" +
                          encodeURIComponent(e.id)) as any,
                      )
                    }
                  />
                </View>
                <Label>{e.institution}</Label>
                <Copy>{[e.degree, e.course].filter(Boolean).join(" · ")}</Copy>
                <Copy muted>
                  {dateRange(e.startDate, e.endDate, e.isCurrent)}
                </Copy>
                {e.description ? <Copy>{e.description}</Copy> : null}
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={"Remove education " + e.institution}
                  disabled={blocked}
                  onPress={() => {
                    setError("");
                    setRemove({
                      type: "education",
                      id: e.id,
                      label: e.institution,
                    });
                  }}
                >
                  <Copy muted>Remove education</Copy>
                </Pressable>
              </View>
            ))}
            <Pill
              label="+ Add Education"
              tone="soft"
              disabled={blocked}
              onPress={() => router.push("/profile/edit/education")}
            />
          </Section>
          <Section
            title="Skills"
            right={
              <Pill
                label="Edit skills"
                tone="soft"
                disabled={blocked}
                onPress={() => router.push("/profile/edit/skills")}
              />
            }
          >
            <ProfileChips items={skills} />
            {!skills.length ? <Copy muted>No skills added yet.</Copy> : null}
          </Section>
          <Section title="Social Links">
            <Copy muted>Links save as you add or remove them.</Copy>
            {links.map((l: any) => (
              <View key={l.platform} style={{ gap: 8 }}>
                <FormField
                  label={
                    l.platform === "x"
                      ? "X"
                      : l.platform[0].toUpperCase() + l.platform.slice(1)
                  }
                  value={l.url}
                  editable={false}
                />
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={"Remove " + l.platform}
                  disabled={blocked}
                  onPress={() => {
                    setError("");
                    setRemove({
                      type: "link",
                      id: l.platform,
                      label: l.platform + " link",
                    });
                  }}
                >
                  <Copy muted>Remove link</Copy>
                </Pressable>
              </View>
            ))}
            {available.length ? (
              <>
                <ProfileChips
                  items={available}
                  selected={[newPlatform || available[0]]}
                  disabled={blocked}
                  onSelect={setNewPlatform}
                />
                <FormField
                  label="New profile URL"
                  value={newUrl}
                  onChange={setNewUrl}
                  maxLength={2048}
                  editable={!blocked}
                  placeholder="https://…"
                />
                <Pill
                  label={m.addSocialLink.isPending ? "Adding…" : "Add link"}
                  tone="soft"
                  disabled={
                    !newUrl.trim() || blocked || m.addSocialLink.isPending
                  }
                  onPress={addLink}
                />
              </>
            ) : null}
          </Section>
          <Notice message={error} error />
          <Pill
            label={busy ? "Saving…" : "Save Changes"}
            disabled={blocked}
            onPress={save}
          />
          <Pill label="Cancel" tone="gray" disabled={blocked} onPress={back} />
        </View>
      </ScrollView>
      <BottomSheet
        visible={!!remove}
        onClose={() => !removing && setRemove(null)}
      >
        <View style={{ padding: 20, gap: 16 }}>
          <Label size={20}>Remove {remove?.label}?</Label>
          <Copy muted>This removes the item from your profile.</Copy>
          <Notice message={error} error />
          <Pill
            label={removing ? "Removing…" : "Confirm remove"}
            tone="red"
            disabled={removing}
            onPress={confirmRemove}
          />
          <Pill
            label="Cancel"
            tone="gray"
            disabled={removing}
            onPress={() => setRemove(null)}
          />
        </View>
      </BottomSheet>
    </View>
  );
}
export default function EditProfileScreen() {
  const { user } = useAuth();
  return user?.username ? (
    <QueryBoundary>
      <Editor username={user.username} />
    </QueryBoundary>
  ) : (
    <View style={{ padding: 24 }}>
      <Copy muted>Finish onboarding to edit your profile.</Copy>
    </View>
  );
}
