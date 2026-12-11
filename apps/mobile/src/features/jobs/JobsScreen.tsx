import { useState } from "react";
import { Image, Pressable, ScrollView, View } from "react-native";
import { Text } from "../../ui";
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { QueryBoundary } from "../../components/QueryBoundary";
import { FIcon } from "../../components/FIcon";
import {
  useJobFeed,
  useSavedJobs,
  useAppliedJobs,
  useJobPreferences,
  useSaveJobPreferences,
  useToggleSaveJob,
} from "../../services/jobs.hooks";
import {
  WORK_MODES,
  WORK_MODE_LABELS,
  EMPLOYMENT_TYPES,
  EMPLOYMENT_LABELS,
} from "../../services/jobs";
import {
  C,
  Label,
  GlyphButton,
  Field,
  Notice,
  SearchField,
  CompanyIdentity,
  JobTags,
  JobStatus,
  JobButton,
  JobSkeleton,
  JobChips,
  Copy,
} from "./jobUi";
type Tab = "Discover" | "Saved" | "Applied";
function JobCard({ job, tab }: { job: any; tab?: Tab }) {
  const save = useToggleSaveJob(),
    [error, setError] = useState("");
  return (
    <View
      style={{
        padding: 16,
        gap: 16,
        borderBottomWidth: 1,
        borderBottomColor: C.line,
      }}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={"View company " + job.company.name}
        disabled={!job.company.id}
        onPress={() => router.push(("/company/" + job.company.id) as any)}
      >
        <CompanyIdentity company={job.company} />
      </Pressable>
      <JobTags items={job.company.tags} />
      <View
        style={{
          padding: 12,
          borderWidth: 1,
          borderColor: C.line,
          borderRadius: 8,
          gap: 12,
        }}
      >
        <Label size={16}>{job.title}</Label>
        <Copy>
          {job.location} · {job.workMode} · {job.salary}
        </Copy>
        <JobStatus job={job} />
        {job.removed ? <Copy muted>This listing has been removed.</Copy> : null}
        {tab === "Applied" && job.applicationId ? (
          <JobButton
            label="Evidence you shared"
            tone="gray"
            onPress={() =>
              router.push(
                ("/jobs/applied/" + job.applicationId + "/evidence") as any,
              )
            }
          />
        ) : null}
        <Notice message={error} error />
        <View style={{ flexDirection: "row", gap: 10 }}>
          <View style={{ flex: 1 }}>
            <JobButton
              label={
                save.isPending ? "Saving…" : job.isSaved ? "Saved" : "Save"
              }
              tone={job.isSaved ? "green" : "gray"}
              disabled={save.isPending}
              onPress={() => {
                setError("");
                save.mutate(
                  { id: job.id },
                  { onError: (e: any) => setError(e.message) },
                );
              }}
            />
          </View>
          <View style={{ flex: 1 }}>
            <JobButton
              label={job.hasApplied ? "View Application" : "View Job"}
              tone={job.hasApplied ? "gray" : "navy"}
              onPress={() => router.push(("/jobs/" + job.id) as any)}
            />
          </View>
        </View>
      </View>
    </View>
  );
}
function List({ q, query, tab }: { q: any; query: string; tab: Tab }) {
  const jobs = q.data.jobs.filter((j: any) =>
    (j.title + " " + j.company.name + " " + j.location)
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  );
  return (
    <ScrollView contentContainerStyle={{ paddingBottom: 24, flexGrow: 1 }}>
      {jobs.length ? (
        jobs.map((j: any) => <JobCard key={j.id} job={j} tab={tab} />)
      ) : (
        <View
          style={{
            padding: 32,
            minHeight: 220,
            alignItems: "center",
            justifyContent: "center",
            gap: 12,
          }}
        >
          <Label size={20}>
            {query
              ? "No matching jobs"
              : tab === "Saved"
                ? "Your saved jobs"
                : tab === "Applied"
                  ? "Your applications"
                  : "No jobs match your preferences"}
          </Label>
          <Copy muted>
            {query
              ? "Try another role, company, or location."
              : tab === "Saved"
                ? "Save a role to revisit it here."
                : tab === "Applied"
                  ? "Roles you apply to will appear here."
                  : "Update your preferences or explore recommended roles below."}
          </Copy>
          {tab === "Discover" ? (
            <JobButton
              label="Edit preferences"
              tone="soft"
              onPress={() => router.push("/jobs/preferences")}
            />
          ) : null}
        </View>
      )}
      {!jobs.length &&
      !query &&
      tab === "Discover" &&
      q.data.recommendations.length ? (
        <>
          <View style={{ padding: 16 }}>
            <Label size={20}>Recommended jobs</Label>
            <Copy muted>Other opportunities to explore</Copy>
          </View>
          {q.data.recommendations.map((j: any) => (
            <JobCard key={j.id} job={j} />
          ))}
        </>
      ) : null}
      {q.hasNextPage ? (
        <View style={{ padding: 16 }}>
          <JobButton
            label={q.isFetchingNextPage ? "Loading…" : "Load more"}
            tone="soft"
            disabled={q.isFetchingNextPage}
            onPress={() => q.fetchNextPage()}
          />
        </View>
      ) : null}
    </ScrollView>
  );
}
function Feed(props: any) {
  return <List q={useJobFeed()} {...props} />;
}
function Saved(props: any) {
  return <List q={useSavedJobs()} {...props} />;
}
function Applied(props: any) {
  return <List q={useAppliedJobs()} {...props} />;
}
function Setup() {
  const save = useSaveJobPreferences(),
    [role, setRole] = useState(""),
    [modes, setModes] = useState<string[]>([]),
    [types, setTypes] = useState<string[]>([]),
    [error, setError] = useState("");
  const toggle = (
    value: string,
    items: string[],
    set: (items: string[]) => void,
  ) =>
    set(
      items.includes(value)
        ? items.filter((i) => i !== value)
        : [...items, value],
    );
  function submit() {
    setError("");
    if (!role.trim() || !modes.length || !types.length) {
      setError("Enter a role, work preference and job type.");
      return;
    }
    save.mutate(
      { role: role.trim(), workModes: modes, jobTypes: types },
      { onError: (e: any) => setError(e.message) },
    );
  }
  return (
    <ScrollView
      contentContainerStyle={{ padding: 16, paddingBottom: 32, gap: 24 }}
    >
      <Image
        source={require("../../../assets/jobs/empty-jobs.png")}
        style={{ width: "100%", aspectRatio: 722 / 495, borderRadius: 8 }}
        resizeMode="contain"
      />
      <View style={{ alignItems: "center", gap: 12 }}>
        <Label size={24}>Your next role is out there</Label>
        <Copy>
          Tell us what you're looking for and we'll surface jobs that fit your
          role, city, and salary range.
        </Copy>
      </View>
      <Notice message={error} error />
      <Label>Job Role</Label>
      <Field
        accessibilityLabel="Job role"
        placeholder="Product Designer"
        value={role}
        maxLength={120}
        onChangeText={setRole}
      />
      <Label>Work Preference</Label>
      <JobChips
        options={WORK_MODES.map((key) => ({
          key,
          label: WORK_MODE_LABELS[key],
        }))}
        selected={modes}
        onSelect={(v) => toggle(v, modes, setModes)}
      />
      <Label>Job Type</Label>
      <JobChips
        options={EMPLOYMENT_TYPES.map((key) => ({
          key,
          label: EMPLOYMENT_LABELS[key],
        }))}
        selected={types}
        onSelect={(v) => toggle(v, types, setTypes)}
      />
      <JobButton
        label={save.isPending ? "Saving…" : "Seek Jobs"}
        tone="blue"
        disabled={save.isPending}
        onPress={submit}
      />
    </ScrollView>
  );
}
function JobsView() {
  const i = useSafeAreaInsets(),
    { data: prefs } = useJobPreferences(),
    [tab, setTab] = useState<Tab>("Discover"),
    [search, setSearch] = useState(false),
    [query, setQuery] = useState("");
  return (
    <View style={{ flex: 1, backgroundColor: "white", paddingTop: i.top }}>
      <View
        style={{
          height: 49,
          paddingHorizontal: 16,
          flexDirection: "row",
          alignItems: "center",
          gap: 14,
          borderBottomWidth: 1,
          borderBottomColor: C.line,
        }}
      >
        {(["Discover", "Saved", "Applied"] as Tab[]).map((t, n) => (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t + " jobs"}
            key={t}
            onPress={() => setTab(t)}
            style={{
              height: 49,
              flexDirection: "row",
              gap: 5,
              alignItems: "center",
              borderBottomWidth: 2,
              borderBottomColor: tab === t ? C.blue : "transparent",
            }}
          >
            <FIcon
              name={
                n === 0
                  ? "eventDiscoverActive"
                  : n === 1
                    ? "bookmark"
                    : "briefcase"
              }
              size={20}
              color={tab === t ? C.blueText : C.muted}
            />
            <Text
              style={{
                fontSize: 14,
                fontFamily: "Graphik-Medium",
                color: tab === t ? C.blueText : C.muted,
              }}
            >
              {t}
            </Text>
          </Pressable>
        ))}
        <View style={{ flex: 1 }} />
        <Pressable
          hitSlop={11}
          accessibilityRole="button"
          accessibilityLabel="Search jobs"
          onPress={() => setSearch((v) => !v)}
        >
          <FIcon name="search" size={22} color={C.dark} />
        </Pressable>
      </View>
      {search ? (
        <View style={{ padding: 16 }}>
          <SearchField
            label="Search jobs"
            value={query}
            onChangeText={setQuery}
          />
        </View>
      ) : null}
      {!prefs.preferencesSet && tab === "Discover" ? (
        <Setup />
      ) : (
        <>
          <View
            style={{
              padding: 16,
              gap: 8,
              borderBottomWidth: 1,
              borderBottomColor: C.line,
            }}
          >
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
              }}
            >
              <View style={{ flex: 1, minWidth: 0 }}>
                <Label size={20}>
                  {prefs.preferences?.role || "Your opportunities"}
                </Label>
              </View>
              <GlyphButton
                name="edit"
                label="Edit preferences"
                soft
                onPress={() => router.push("/jobs/preferences")}
              />
            </View>
            <Copy muted>
              {prefs.preferences?.location
                ? "Matching your location preference: " +
                  prefs.preferences.location
                : (prefs.preferences?.workModes ?? [])
                    .map((m: string) => WORK_MODE_LABELS[m])
                    .join(" · ") || "Explore roles that fit you"}
            </Copy>
          </View>
          <QueryBoundary key={tab} pending={<JobSkeleton />}>
            {tab === "Discover" ? (
              <Feed tab={tab} query={query} />
            ) : tab === "Saved" ? (
              <Saved tab={tab} query={query} />
            ) : (
              <Applied tab={tab} query={query} />
            )}
          </QueryBoundary>
        </>
      )}
    </View>
  );
}
export default function JobsScreen() {
  return (
    <QueryBoundary pending={<JobSkeleton />}>
      <JobsView />
    </QueryBoundary>
  );
}
