import { useState } from "react";
import { Linking, ScrollView, View } from "react-native";
import { QueryBoundary } from "../../components/QueryBoundary";
import { router } from "expo-router";
import {
  useJobPreferences,
  useSaveJobPreferences,
  useResume,
  useSaveResume,
} from "../../services/jobs.hooks";
import { useMediaUpload } from "../../services/media.hooks";
import { pickResume } from "../../utils/pickDocument";
import {
  WORK_MODES,
  WORK_MODE_LABELS,
  EMPLOYMENT_TYPES,
  EMPLOYMENT_LABELS,
  EXPERIENCE_LEVELS,
  EXPERIENCE_LABELS,
  COMPANY_SIZES,
  COMPANY_SIZE_LABELS,
  INVESTMENT_STAGES,
  INVESTMENT_STAGE_LABELS,
} from "../../services/jobs";
import {
  C,
  Header,
  Label,
  Field,
  Notice,
  JobButton,
  JobChips,
  JobSkeleton,
  Copy,
} from "./jobUi";
function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <View
      style={{
        padding: 16,
        gap: 12,
        borderBottomWidth: 1,
        borderBottomColor: C.line,
      }}
    >
      <Label size={18}>{title}</Label>
      {children}
    </View>
  );
}
function Choices({
  title,
  options,
  labels,
  selected,
  onSelect,
}: {
  title: string;
  options: string[];
  labels: Record<string, string>;
  selected: string[];
  onSelect: (key: string) => void;
}) {
  return (
    <Section title={title}>
      <JobChips
        options={options.map((key) => ({ key, label: labels[key] }))}
        selected={selected}
        onSelect={onSelect}
      />
    </Section>
  );
}
function ResumeField() {
  const q = useResume(),
    upload = useMediaUpload(),
    attach = useSaveResume(),
    [name, setName] = useState(""),
    [pendingId, setPendingId] = useState(""),
    [error, setError] = useState("");
  const busy = upload.isPending || attach.isPending;
  async function choose() {
    setError("");
    try {
      const picked = await pickResume();
      if (!picked) return;
      setName(picked.name);
      const result = await upload.mutateAsync({
        file: picked.blob,
        kind: "resume",
      });
      setPendingId(result.mediaId);
      await attach.mutateAsync(result.mediaId);
      setPendingId("");
    } catch (e: any) {
      setError(e.message || "Could not upload your résumé.");
    }
  }
  return (
    <Section title="Upload Resume">
      <Notice message={error} error />
      {q.isError ? (
        <JobButton
          label="Retry résumé status"
          tone="soft"
          onPress={() => q.refetch()}
        />
      ) : q.isPending ? (
        <Copy muted>Loading résumé…</Copy>
      ) : q.data?.uploaded ? (
        <View
          style={{
            padding: 12,
            borderRadius: 10,
            borderWidth: 1,
            borderColor: C.line,
            backgroundColor: "#f8f8fa",
            flexDirection: "row",
            alignItems: "center",
            gap: 8,
          }}
        >
          <View style={{ flex: 1, gap: 4 }}>
            <Label size={14}>{name || "Résumé on file"}</Label>
            <Copy muted>
              {q.data.status === "ready"
                ? "Ready to apply"
                : q.data.status === "failed"
                  ? "Could not parse résumé"
                  : "Résumé processing…"}
            </Copy>
          </View>
          <JobButton
            label="View"
            tone="soft"
            onPress={async () => {
              setError("");
              try {
                const latest = await q.refetch();
                if (!latest.data?.fileUrl)
                  throw new Error("This résumé is not available to view yet.");
                await Linking.openURL(latest.data.fileUrl);
              } catch (e: any) {
                setError(e.message);
              }
            }}
          />
        </View>
      ) : (
        <Copy muted>A résumé is required before you apply.</Copy>
      )}
      <JobButton
        label={
          busy
            ? "Uploading…"
            : q.data?.uploaded
              ? "Replace from device"
              : "Upload from device"
        }
        tone="soft"
        disabled={busy}
        onPress={choose}
      />
      {pendingId && !busy ? (
        <JobButton
          label="Retry attaching résumé"
          tone="soft"
          onPress={() =>
            attach.mutate(pendingId, {
              onSuccess: () => {
                setPendingId("");
                setError("");
              },
              onError: (e: any) => setError(e.message),
            })
          }
        />
      ) : null}
      {q.data?.failureReason ? (
        <Notice message={q.data.failureReason} error />
      ) : null}
    </Section>
  );
}
function PreferencesForm() {
  const { data: p } = useJobPreferences(),
    existing: any = p.preferences ?? {},
    save = useSaveJobPreferences();
  const [role, setRole] = useState<string>(existing.role ?? ""),
    [location, setLocation] = useState<string>(existing.location ?? ""),
    [min, setMin] = useState<string>(existing.salaryMin?.toString() ?? ""),
    [max, setMax] = useState<string>(existing.salaryMax?.toString() ?? ""),
    [skills, setSkills] = useState<string>((existing.skills ?? []).join(", ")),
    [markets, setMarkets] = useState<string>(
      (existing.markets ?? []).join(", "),
    ),
    [modes, setModes] = useState<string[]>(existing.workModes ?? []),
    [types, setTypes] = useState<string[]>(existing.jobTypes ?? []),
    [experience, setExperience] = useState<string | null>(
      existing.experience ?? null,
    ),
    [size, setSize] = useState<string | null>(existing.companySize ?? null),
    [stage, setStage] = useState<string | null>(
      existing.investmentStage ?? null,
    ),
    [remote, setRemote] = useState<boolean>(existing.onlyRemote ?? false),
    [responsive, setResponsive] = useState<boolean>(
      existing.onlyResponsive ?? false,
    ),
    [error, setError] = useState("");
  const csv = (v: string) => [
    ...new Set(
      v
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
    ),
  ];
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
      setError(
        "Enter a role and select at least one work preference and job type.",
      );
      return;
    }
    if (
      [min, max].some(
        (s) =>
          s !== "" &&
          (!Number.isFinite(Number(s)) ||
            Number(s) < 0 ||
            Number(s) > 2147483647),
      ) ||
      (min !== "" && max !== "" && Number(min) > Number(max))
    ) {
      setError(
        "Enter a valid salary range with the minimum below the maximum.",
      );
      return;
    }
    if (
      csv(skills).length > 20 ||
      csv(markets).length > 10 ||
      [...csv(skills), ...csv(markets)].some((s) => s.length > 60)
    ) {
      setError(
        "Use up to 20 skills and 10 markets, each within 60 characters.",
      );
      return;
    }
    save.mutate(
      {
        role: role.trim(),
        location: location.trim(),
        workModes: modes,
        jobTypes: types,
        skills: csv(skills),
        markets: csv(markets),
        ...(min !== "" ? { salaryMin: Math.round(Number(min)) } : {}),
        ...(max !== "" ? { salaryMax: Math.round(Number(max)) } : {}),
        ...(experience ? { experience } : {}),
        ...(size ? { companySize: size } : {}),
        ...(stage ? { investmentStage: stage } : {}),
        onlyRemote: remote,
        onlyResponsive: responsive,
      },
      {
        onSuccess: () => router.replace("/jobs" as any),
        onError: (e: any) =>
          setError(e.message || "Could not update preferences."),
      },
    );
  }
  return (
    <View style={{ flex: 1, backgroundColor: "white" }}>
      <Header
        title="Job Preference"
        close
        right={
          <JobButton
            label={save.isPending ? "Saving…" : "Save"}
            tone="gray"
            disabled={save.isPending}
            onPress={submit}
          />
        }
      />
      <ScrollView contentContainerStyle={{ paddingBottom: 32 }}>
        {error ? (
          <View style={{ padding: 16 }}>
            <Notice message={error} error />
          </View>
        ) : null}
        <ResumeField />
        <Section title="Job Role">
          <Field
            accessibilityLabel="Job role"
            maxLength={120}
            value={role}
            onChangeText={setRole}
            placeholder="Product Designer"
          />
        </Section>
        <Section title="Location">
          <Field
            accessibilityLabel="Job location"
            maxLength={120}
            value={location}
            onChangeText={setLocation}
            placeholder="City, country"
          />
        </Section>
        <Section title="Salary (per year)">
          <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
            <View style={{ flex: 1 }}>
              <Field
                accessibilityLabel="Minimum salary"
                keyboardType="numeric"
                value={min}
                onChangeText={setMin}
                placeholder="Minimum"
              />
            </View>
            <Copy muted>—</Copy>
            <View style={{ flex: 1 }}>
              <Field
                accessibilityLabel="Maximum salary"
                keyboardType="numeric"
                value={max}
                onChangeText={setMax}
                placeholder="Maximum"
              />
            </View>
          </View>
        </Section>
        <Choices
          title="Job Type"
          options={EMPLOYMENT_TYPES}
          labels={EMPLOYMENT_LABELS}
          selected={types}
          onSelect={(v) => toggle(v, types, setTypes)}
        />
        <Choices
          title="Work Preference"
          options={WORK_MODES}
          labels={WORK_MODE_LABELS}
          selected={modes}
          onSelect={(v) => toggle(v, modes, setModes)}
        />
        <Section title="Skills">
          <Field
            accessibilityLabel="Job skills"
            value={skills}
            onChangeText={setSkills}
            placeholder="Add skills, separated by commas"
          />
          <JobChips
            options={csv(skills).map((key) => ({ key, label: key }))}
            selected={csv(skills)}
            onSelect={(key) =>
              setSkills(
                csv(skills)
                  .filter((s) => s !== key)
                  .join(", "),
              )
            }
          />
        </Section>
        <Section title="Markets">
          <Field
            accessibilityLabel="Job markets"
            value={markets}
            onChangeText={setMarkets}
            placeholder="Add markets, separated by commas"
          />
          <JobChips
            options={csv(markets).map((key) => ({ key, label: key }))}
            selected={csv(markets)}
            onSelect={(key) =>
              setMarkets(
                csv(markets)
                  .filter((s) => s !== key)
                  .join(", "),
              )
            }
          />
        </Section>
        <Choices
          title="Experience"
          options={EXPERIENCE_LEVELS}
          labels={EXPERIENCE_LABELS}
          selected={experience ? [experience] : []}
          onSelect={(v) => setExperience((old) => (old === v ? null : v))}
        />
        <Choices
          title="Company Size (employees)"
          options={COMPANY_SIZES}
          labels={COMPANY_SIZE_LABELS}
          selected={size ? [size] : []}
          onSelect={(v) => setSize((old) => (old === v ? null : v))}
        />
        <Choices
          title="Investment Stage"
          options={INVESTMENT_STAGES}
          labels={INVESTMENT_STAGE_LABELS}
          selected={stage ? [stage] : []}
          onSelect={(v) => setStage((old) => (old === v ? null : v))}
        />
        <Section title="Remote Culture">
          <JobChips
            options={[
              { key: "remote", label: "Only mostly or fully remote companies" },
            ]}
            selected={remote ? ["remote"] : []}
            onSelect={() => setRemote((v) => !v)}
          />
        </Section>
        <Section title="Responsiveness">
          <JobChips
            options={[
              { key: "responsive", label: "Only responsive companies" },
            ]}
            selected={responsive ? ["responsive"] : []}
            onSelect={() => setResponsive((v) => !v)}
          />
        </Section>
        <View style={{ padding: 16 }}>
          <JobButton
            label={save.isPending ? "Saving…" : "Update"}
            tone="gray"
            disabled={save.isPending}
            onPress={submit}
          />
        </View>
      </ScrollView>
    </View>
  );
}
export default function JobPreferencesScreen() {
  return (
    <QueryBoundary pending={<JobSkeleton />}>
      <PreferencesForm />
    </QueryBoundary>
  );
}
