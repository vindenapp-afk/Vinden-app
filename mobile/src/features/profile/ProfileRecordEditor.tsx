import { useRef, useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { Text, Checkbox } from "@hatch/ui";
import { router, useLocalSearchParams } from "expo-router";
import { QueryBoundary } from "../../components/QueryBoundary";
import { BottomSheet } from "../../components/BottomSheet";
import { useAuth } from "../../state/AuthProvider";
import { useProfile, useProfileMutations } from "../../services/profile.hooks";
import { profileDates } from "../../services/profile";
import { EMPLOYMENT_TYPES, WORK_MODES } from "../../data/settingsData";
import {
  C,
  Header,
  Label,
  Notice,
  Pill,
  Copy,
  FormField,
  ProfileCover,
  ProfileChips,
  RecordLogo,
} from "./profileUi";
type Kind = "experience" | "education";
function Form({ username, kind }: { username: string; kind: Kind }) {
  const { id } = useLocalSearchParams<{ id?: string }>(),
    { data } = useProfile(username),
    user = data.user,
    m = useProfileMutations(username),
    record = id
      ? (kind === "experience" ? user.experiences : user.educations)?.find(
          (e: any) => e.id === id,
        )
      : null,
    viewOnly = !!id,
    experience = kind === "experience";
  const [primary, setPrimary] = useState(
      record?.jobTitle ?? record?.institution ?? "",
    ),
    [company, setCompany] = useState(record?.company ?? ""),
    [degree, setDegree] = useState(record?.degree ?? ""),
    [course, setCourse] = useState(record?.course ?? ""),
    [employment, setEmployment] = useState(
      record?.employmentType ?? "full_time",
    ),
    [start, setStart] = useState(record?.startDate?.slice(0, 10) ?? ""),
    [end, setEnd] = useState(record?.endDate?.slice(0, 10) ?? ""),
    [current, setCurrent] = useState(record?.isCurrent ?? false),
    [location, setLocation] = useState(record?.location ?? ""),
    [mode, setMode] = useState(record?.workMode ?? "onsite"),
    [description, setDescription] = useState(record?.description ?? ""),
    [error, setError] = useState("");
  const mutation = experience ? m.addExperience : m.addEducation,
    busy = mutation.isPending,
    readOnly = viewOnly || busy;
  function back() {
    if (!busy)
      router.canGoBack() ? router.back() : router.replace("/profile/edit");
  }
  const saveLock = useRef(false);
  function save() {
    if (readOnly || saveLock.current) return;
    setError("");
    try {
      if (!primary.trim())
        throw new Error(
          experience
            ? "Job title is required."
            : "School / institution is required.",
        );
      const dates = profileDates(start, end, current);
      const body = {
        ...dates,
        description: description.trim() || undefined,
        ...(experience
          ? {
              jobTitle: primary.trim(),
              company: company.trim() || undefined,
              employmentType: employment,
              location: location.trim() || undefined,
              workMode: mode,
            }
          : {
              institution: primary.trim(),
              degree: degree.trim() || undefined,
              course: course.trim() || undefined,
            }),
      };
      saveLock.current = true;
      mutation.mutate(body, {
        onSettled: () => {
          saveLock.current = false;
        },
        onSuccess: () =>
          router.canGoBack() ? router.back() : router.replace("/profile/edit"),
        onError: (e: any) =>
          setError(e.message || "Could not save. Your entries are kept."),
      });
    } catch (e: any) {
      setError(e.message);
    }
  }
  const title = experience ? "Experience" : "Education";
  return (
    <View style={{ flex: 1, backgroundColor: "white" }}>
      <Header title="Edit Profile" fallback="/profile/edit" />
      <ProfileCover user={user} />
      <BottomSheet visible onClose={back}>
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ padding: 16, paddingBottom: 24, gap: 24 }}
        >
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 16,
            }}
          >
            <Label size={20}>{title}</Label>
            {!viewOnly ? (
              <Pill
                label={busy ? "Saving…" : "Save"}
                disabled={busy}
                onPress={save}
              />
            ) : null}
          </View>
          {viewOnly ? (
            <Notice
              message={
                record
                  ? "Existing records can be viewed and removed. Editing them is not available yet."
                  : "This record is no longer available."
              }
            />
          ) : null}
          <RecordLogo
            name={experience ? company || "Company" : primary || "School"}
          />
          <FormField
            label={
              experience ? "Job Title" : "School / College / University Name"
            }
            value={primary}
            onChange={setPrimary}
            maxLength={100}
            editable={!readOnly}
          />
          {experience ? (
            <>
              <FormField
                label="Company Name"
                value={company}
                onChange={setCompany}
                maxLength={100}
                editable={!readOnly}
              />
              <View style={{ gap: 12 }}>
                <Label>Employment Type</Label>
                <ProfileChips
                  items={EMPLOYMENT_TYPES.filter(
                    ([v]) => v !== "co_founder",
                  ).map(([, l]) => l)}
                  selected={[
                    EMPLOYMENT_TYPES.find(([v]) => v === employment)?.[1] ?? "",
                  ]}
                  disabled={readOnly}
                  onSelect={(l) =>
                    setEmployment(
                      EMPLOYMENT_TYPES.find(([, label]) => label === l)![0],
                    )
                  }
                />
              </View>
            </>
          ) : (
            <>
              <FormField
                label="Degree"
                value={degree}
                onChange={setDegree}
                maxLength={100}
                editable={!readOnly}
              />
              <FormField
                label="Field of Study"
                value={course}
                onChange={setCourse}
                maxLength={100}
                editable={!readOnly}
              />
            </>
          )}
          <View style={{ gap: 12 }}>
            <Label>Duration</Label>
            <FormField
              label="Start date"
              value={start}
              onChange={setStart}
              maxLength={10}
              editable={!readOnly}
              placeholder="YYYY-MM or YYYY-MM-DD"
            />
            {!current ? (
              <FormField
                label="End date"
                value={end}
                onChange={setEnd}
                maxLength={10}
                editable={!readOnly}
                placeholder="YYYY-MM or YYYY-MM-DD"
              />
            ) : null}
            <View
              style={{ flexDirection: "row", gap: 8, alignItems: "center" }}
            >
              <Checkbox
                checked={current}
                disabled={readOnly}
                onValueChange={setCurrent}
                accessibilityLabel={
                  experience
                    ? "I currently work here"
                    : "I currently study here"
                }
              />
              <Copy muted>
                {experience
                  ? "I currently work here"
                  : "I currently study here"}
              </Copy>
            </View>
          </View>
          {experience ? (
            <>
              <FormField
                label="Location"
                value={location}
                onChange={setLocation}
                maxLength={100}
                editable={!readOnly}
              />
              <View style={{ gap: 12 }}>
                <Label>Work Mode</Label>
                <ProfileChips
                  items={WORK_MODES.map(([, l]) => l)}
                  selected={[WORK_MODES.find(([v]) => v === mode)?.[1] ?? ""]}
                  disabled={readOnly}
                  onSelect={(l) =>
                    setMode(WORK_MODES.find(([, label]) => label === l)![0])
                  }
                />
              </View>
            </>
          ) : __DEV__ ? (
            <View style={{ gap: 12 }}>
              <Label>Program Type · Preview</Label>
              <ProfileChips
                items={["Full-time", "Part-time", "Online"]}
                disabled
              />
              <Copy muted>
                Program type is not saved by the current profile service.
              </Copy>
            </View>
          ) : null}
          <FormField
            label="Description"
            value={description}
            onChange={setDescription}
            maxLength={1000}
            multiline
            editable={!readOnly}
          />
          <Notice message={error} error />
          {!viewOnly ? (
            <Pill
              label={busy ? "Saving…" : "Save " + title}
              disabled={busy}
              onPress={save}
            />
          ) : null}
          <Pill
            label={viewOnly ? "Close" : "Cancel"}
            tone="gray"
            disabled={busy}
            onPress={back}
          />
        </ScrollView>
      </BottomSheet>
    </View>
  );
}
export function ProfileRecordEditor({ kind }: { kind: Kind }) {
  const { user } = useAuth();
  return user?.username ? (
    <QueryBoundary>
      <Form username={user.username} kind={kind} />
    </QueryBoundary>
  ) : (
    <View style={{ padding: 24 }}>
      <Copy muted>Finish onboarding to edit your profile.</Copy>
    </View>
  );
}
