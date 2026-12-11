import { useState } from "react";
import { Linking, ScrollView, View } from "react-native";
import { Text } from "../../ui";
import { router } from "expo-router";
import { QueryBoundary } from "../../components/QueryBoundary";
import { BottomSheet } from "../../components/BottomSheet";
import { useJob, useJobActions } from "../../services/jobs.hooks";
import { isResumeRequired } from "../../services/jobs";
import { useApplyPreview } from "../../services/evidence.hooks";
import { CircleAvatar } from "../home/homeUi";
import {
  C,
  Header,
  Label,
  Field,
  Notice,
  CompanyIdentity,
  JobStatus,
  JobButton,
  JobChips,
  JobSkeleton,
  Copy,
} from "./jobUi";
function Description({ text }: { text: string }) {
  return (
    <View style={{ gap: 12 }}>
      {text
        .split(/\n\s*\n/)
        .filter(Boolean)
        .map((line, n) =>
          /^https?:\/\/\S+$/.test(line.trim()) ? (
            <Text
              key={n}
              onPress={() => Linking.openURL(line.trim())}
              style={{ fontSize: 14, lineHeight: 22, color: C.blueText }}
            >
              {line.trim()}
            </Text>
          ) : (
            <Text
              selectable
              key={n}
              style={{ fontSize: 14, lineHeight: 22, color: C.dark }}
            >
              {line}
            </Text>
          ),
        )}
    </View>
  );
}
function JobView({ id }: { id: string }) {
  const { data: job } = useJob(id),
    actions = useJobActions(id);
  const [sheet, setSheet] = useState<"apply" | "options" | "report" | null>(
      null,
    ),
    [letter, setLetter] = useState(""),
    [reason, setReason] = useState(""),
    [notice, setNotice] = useState(""),
    [error, setError] = useState(false),
    [resumeNeeded, setResumeNeeded] = useState(false);
  const unavailable = job.removed || job.status !== "active";
  async function apply() {
    setNotice("");
    setError(false);
    setResumeNeeded(false);
    try {
      await actions.apply.mutateAsync(letter.trim() || undefined);
      setSheet(null);
      setNotice("Application submitted.");
    } catch (e: any) {
      setError(true);
      setResumeNeeded(isResumeRequired(e));
      setNotice(
        isResumeRequired(e)
          ? "Upload a résumé in Job Preference before applying."
          : e.message || "Could not apply. Your letter is kept.",
      );
    }
  }
  const save = () => {
    setNotice("");
    setError(false);
    actions.toggleSave.mutate(undefined, {
      onError: (e: any) => {
        setError(true);
        setNotice(e.message);
      },
    });
  };
  return (
    <View style={{ flex: 1, backgroundColor: "white" }}>
      <Header
        title={job.title}
        right={
          <JobButton
            label={job.isSaved ? "Unsave" : "Save"}
            tone="gray"
            onPress={save}
            disabled={actions.toggleSave.isPending}
          />
        }
      />
      <ScrollView contentContainerStyle={{ paddingBottom: 24 }}>
        <View style={{ padding: 16, gap: 24 }}>
          <CompanyIdentity company={job.company} />
          <View style={{ gap: 10 }}>
            <Label size={20}>{job.title}</Label>
            <Copy>
              {job.employmentLabel} · {job.workMode} · {job.salary}
            </Copy>
            <JobStatus job={job} />
            {job.hasApplied ? (
              <Notice
                message={
                  "Applied" +
                  (job.applicationStatus ? " · " + job.applicationStatus : "")
                }
              />
            ) : null}
            {unavailable ? (
              <Notice message="This listing is no longer accepting applications." />
            ) : null}
          </View>
          <View
            style={{
              borderWidth: 1,
              borderColor: C.line,
              borderRadius: 8,
              paddingHorizontal: 16,
            }}
          >
            {[
              ["Location", job.location],
              ["Work Mode", job.workMode],
              ["Visa Sponsorship", job.visaSponsorship],
            ].map(([label, value], n) => (
              <View
                key={label}
                style={{
                  paddingVertical: 12,
                  borderBottomWidth: n === 2 ? 0 : 1,
                  borderBottomColor: C.line,
                  flexDirection: "row",
                  gap: 12,
                }}
              >
                <View style={{ flex: 1 }}>
                  <Copy>{label}</Copy>
                </View>
                <View style={{ flex: 1, alignItems: "flex-end" }}>
                  <Copy muted>{value}</Copy>
                </View>
              </View>
            ))}
          </View>
          {job.skills.length ? (
            <View style={{ gap: 12 }}>
              <Label>Skills</Label>
              <JobChips
                options={job.skills.map((key: string) => ({ key, label: key }))}
                selected={job.matchedSkills}
                onSelect={() => {}}
              />
            </View>
          ) : null}
          {job.hiringContact ? (
            <View style={{ gap: 12 }}>
              <Label>Hiring Contact</Label>
              <View
                style={{
                  padding: 12,
                  borderWidth: 1,
                  borderColor: C.line,
                  borderRadius: 8,
                  flexDirection: "row",
                  gap: 10,
                  alignItems: "center",
                }}
              >
                <CircleAvatar
                  name={job.hiringContact.name || "Hiring contact"}
                  uri={job.hiringContact.avatarUrl}
                  size={40}
                />
                <View style={{ flex: 1 }}>
                  <Label size={14}>
                    {job.hiringContact.name || "Hiring contact"}
                  </Label>
                  <Copy muted>{job.hiringContact.role}</Copy>
                </View>
              </View>
            </View>
          ) : null}
          {!sheet ? <Notice message={notice} error={error} /> : null}
          <JobButton
            label="Job options"
            tone="gray"
            onPress={() => {
              setSheet("options");
              setNotice("");
            }}
          />
        </View>
        <View
          style={{
            padding: 16,
            gap: 16,
            borderTopWidth: 1,
            borderTopColor: C.line,
          }}
        >
          <Label size={20}>About The Job</Label>
          {job.description ? (
            <Description text={job.description} />
          ) : (
            <Copy muted>No description provided.</Copy>
          )}
        </View>
      </ScrollView>
      <View
        style={{
          padding: 16,
          paddingBottom: 24,
          flexDirection: "row",
          gap: 12,
          borderTopWidth: 1,
          borderTopColor: C.line,
        }}
      >
        <View style={{ flex: 1 }}>
          <JobButton
            label={job.isSaved ? "Saved" : "Save"}
            tone={job.isSaved ? "green" : "gray"}
            disabled={actions.toggleSave.isPending}
            onPress={save}
          />
        </View>
        <View style={{ flex: 1 }}>
          <JobButton
            label={
              job.hasApplied
                ? "Applied"
                : unavailable
                  ? "Applications closed"
                  : "Apply"
            }
            tone="green"
            disabled={job.hasApplied || unavailable || actions.apply.isPending}
            onPress={() => {
              setSheet("apply");
              setNotice("");
            }}
          />
        </View>
      </View>
      <BottomSheet
        visible={!!sheet}
        onClose={() =>
          !actions.apply.isPending &&
          !actions.report.isPending &&
          setSheet(null)
        }
      >
        <ScrollView contentContainerStyle={{ padding: 20, gap: 16 }}>
          {sheet === "apply" ? (
            <>
              <Label size={20}>Apply for {job.title}</Label>
              <ApplyPreview open={sheet === "apply"} />
              <Field
                accessibilityLabel="Cover letter"
                placeholder="Cover letter (optional)"
                multiline
                maxLength={2000}
                value={letter}
                editable={!actions.apply.isPending}
                onChangeText={setLetter}
              />
              <Copy muted>{letter.length}/2000</Copy>
              <Notice message={notice} error={error} />
              {resumeNeeded ? (
                <JobButton
                  label="Upload résumé"
                  tone="soft"
                  onPress={() => {
                    setSheet(null);
                    router.push("/jobs/preferences");
                  }}
                />
              ) : null}
              <View
                style={{
                  flexDirection: "row",
                  justifyContent: "space-between",
                }}
              >
                <JobButton
                  label="Cancel"
                  tone="gray"
                  disabled={actions.apply.isPending}
                  onPress={() => setSheet(null)}
                />
                <JobButton
                  label={
                    actions.apply.isPending ? "Applying…" : "Submit Application"
                  }
                  tone="blue"
                  disabled={actions.apply.isPending}
                  onPress={apply}
                />
              </View>
            </>
          ) : sheet === "options" ? (
            <>
              <Label size={20}>Job options</Label>
              <JobButton
                label="Report Job"
                tone="gray"
                onPress={() => {
                  setSheet("report");
                  setReason("");
                }}
              />
              <JobButton
                label="Hide Job"
                tone="gray"
                disabled={actions.hide.isPending}
                onPress={() =>
                  actions.hide.mutate(undefined, {
                    onSuccess: () => router.replace("/jobs" as any),
                    onError: (e: any) => {
                      setError(true);
                      setNotice(e.message);
                    },
                  })
                }
              />
              <Notice message={notice} error={error} />
            </>
          ) : (
            <>
              <Label size={20}>Report Job</Label>
              <Field
                accessibilityLabel="Report reason"
                placeholder="What is wrong with this listing?"
                value={reason}
                maxLength={200}
                multiline
                onChangeText={setReason}
              />
              <Notice message={notice} error={error} />
              <JobButton
                label={
                  actions.report.isPending ? "Reporting…" : "Submit Report"
                }
                tone="blue"
                disabled={!reason.trim() || actions.report.isPending}
                onPress={() =>
                  actions.report.mutate(reason.trim(), {
                    onSuccess: () => {
                      setSheet(null);
                      setError(false);
                      setNotice("Job reported.");
                    },
                    onError: (e: any) => {
                      setError(true);
                      setNotice(e.message);
                    },
                  })
                }
              />
            </>
          )}
        </ScrollView>
      </BottomSheet>
    </View>
  );
}
/** Before applying: exactly what the company will receive (dry run). */
function ApplyPreview({ open }: { open: boolean }) {
  const { data, isPending, isError, refetch } = useApplyPreview(open);
  if (isPending) return <Copy muted>Checking what will be shared…</Copy>;
  if (isError || !data)
    return (
      <View style={{ gap: 8, alignItems: "flex-start" }}>
        <Copy muted>Could not load the preview.</Copy>
        <JobButton label="Try again" tone="gray" onPress={() => refetch()} />
      </View>
    );
  const works = data.evidence?.works ?? [];
  return (
    <View style={{ gap: 6 }}>
      <Copy>The company will receive:</Copy>
      <Copy>
        •{" "}
        {data.hasResume
          ? "Your résumé"
          : "Your résumé (none on file yet: add one in job preferences first)"}
      </Copy>
      <Copy>• Your profile (name, headline, experience)</Copy>
      {works.length === 0 ? (
        <Copy muted>• No verified works yet, so no work evidence.</Copy>
      ) : (
        works.map((w) => (
          <Copy key={w.postId}>
            • {w.title}
            {w.repo ? ` (${w.repo}${w.shortSha ? ` @ ${w.shortSha}` : ""})` : ""}
            {w.confidence != null ? `: verification ${w.confidence}/100` : ""}
            {w.assessment
              ? ", with the full assessment report including short excerpts of your interview answers"
              : ""}
          </Copy>
        ))
      )}
      <Copy muted>
        This package is frozen when you apply: later changes to your works do
        not update it. You can review it any time under Applied jobs.
      </Copy>
    </View>
  );
}
export default function JobDetailScreen({ id }: { id: string }) {
  return (
    <QueryBoundary key={id} pending={<JobSkeleton />}>
      <JobView id={id} />
    </QueryBoundary>
  );
}
