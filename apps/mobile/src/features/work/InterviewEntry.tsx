import { View } from "react-native";
import { router } from "expo-router";
import { useVerification } from "../../services/verification.hooks";
import { useInterview } from "../../services/interview.hooks";
import { interviewStatusLabel } from "../../services/interview";
import { useAssessment } from "../../services/assessment.hooks";
import AssessmentReport from "../evidence/AssessmentReport";
import { C, Label, Copy, Pill } from "./workUi";

function OwnAssessment({ id }: { id: string }) {
  const { data: report, isPending, isError, refetch } = useAssessment(
    id,
    true,
    true,
  ) as any;
  if (isPending) return <Copy muted>Loading your report…</Copy>;
  if (isError)
    return (
      <View style={{ gap: 8, alignItems: "flex-start" }}>
        <Copy muted>Could not load your report.</Copy>
        <Pill label="Try again" tone="gray" onPress={() => refetch()} />
      </View>
    );
  if (!report)
    return (
      <Copy muted>
        Your assessment report is being prepared. This updates by itself.
      </Copy>
    );
  return <AssessmentReport report={report} />;
}

/**
 * Entry to the one-time AI interview on an own GitHub submission, and the
 * candidate's assessment report once the interview ended. Before the
 * verification finishes it says when the interview unlocks.
 * Port of InterviewEntry in apps/web/src/features/work/WorkDetailScreen.jsx.
 */
export default function InterviewEntry({ id }: { id: string }) {
  const { data: report } = useVerification(id) as any;
  const unlocked = report?.status === "completed";
  const { data: session } = useInterview(id, unlocked) as any;
  return (
    <View
      style={{
        padding: 16,
        gap: 12,
        borderRadius: 8,
        borderWidth: 1,
        borderColor: C.line,
      }}
    >
      <Label>AI project interview</Label>
      {unlocked ? (
        <Copy muted>Status: {interviewStatusLabel(session?.status)}</Copy>
      ) : null}
      <Copy muted>
        A short AI interview about this project. It feeds your assessment
        report, which companies see when you apply.
      </Copy>
      {!unlocked ? (
        <Copy muted>
          {report?.status === "unverifiable" || report?.status === "failed"
            ? "Not available: the interview needs a finished verification."
            : "Unlocks when verification finishes."}
        </Copy>
      ) : (
        <Pill
          label={
            !session
              ? "Start interview"
              : session.status === "in_progress"
                ? "Continue interview"
                : "View interview"
          }
          tone="soft"
          onPress={() => router.push(("/work/" + id + "/interview") as any)}
        />
      )}
      {session && session.status !== "in_progress" ? (
        <OwnAssessment id={id} />
      ) : null}
    </View>
  );
}
