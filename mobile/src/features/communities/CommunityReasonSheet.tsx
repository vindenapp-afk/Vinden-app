import { useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { Text } from "@hatch/ui";
import { BottomSheet } from "../../components/BottomSheet";
import { FIcon } from "../../components/FIcon";
import { C, Field, Label, Notice, Pill } from "./communityUi";
const LEAVE = [
  "Not relevant to me anymore",
  "Too many notifications",
  "Content is low quality",
  "Not active enough",
  "Joined by mistake",
  "Found a better community",
  "Privacy concerns",
  "Don't like the discussions",
  "Too many promotions/spam",
  "Other",
];
const REPORT = [
  "Spam or excessive promotions",
  "Harassment or bullying",
  "Hate speech or offensive content",
  "Misinformation",
  "Inappropriate content",
  "Scam or fraud",
  "Impersonation",
  "Copyright violation",
  "Illegal activities",
  "Other",
];
export function CommunityReasonSheet({
  mode,
  onClose,
  onSubmit,
  busy,
  error,
}: {
  mode: "leave" | "report" | null;
  onClose: () => void;
  onSubmit: (reason: string, detail?: string) => void;
  busy: boolean;
  error?: string;
}) {
  const [reason, setReason] = useState("");
  const [expanded, setExpanded] = useState(false);
  const [detail, setDetail] = useState("");
  const leave = mode === "leave";
  return (
    <BottomSheet
      visible={!!mode}
      onClose={() => {
        if (!busy) {
          setReason("");
          setDetail("");
          setExpanded(false);
          onClose();
        }
      }}
    >
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: 16, paddingTop: 26, gap: 20 }}
      >
        <Label size={20}>
          {leave ? "Reason for leaving" : "Report an Issue"}
        </Label>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={leave ? "Select a reason" : "Select an issue"}
          onPress={() => setExpanded(!expanded)}
          style={{
            height: 40,
            borderWidth: 1,
            borderColor: C.line,
            borderRadius: 24,
            paddingHorizontal: 16,
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <Text
            style={{ fontSize: 16, color: reason ? C.dark : C.muted, flex: 1 }}
          >
            {reason || (leave ? "Select a reason" : "Select an issue")}
          </Text>
          <FIcon name="chevronDown" size={20} color={C.muted} />
        </Pressable>
        {expanded ? (
          <View
            style={{
              borderWidth: 1,
              borderColor: C.line,
              borderRadius: 8,
              padding: 12,
            }}
          >
            {(leave ? LEAVE : REPORT).map((r) => (
              <Pressable
                key={r}
                accessibilityRole="button"
                onPress={() => {
                  setReason(r);
                  setExpanded(false);
                }}
                style={{ minHeight: 36, justifyContent: "center" }}
              >
                <Text style={{ fontSize: 16, lineHeight: 24, color: C.dark }}>
                  {r}
                </Text>
              </Pressable>
            ))}
          </View>
        ) : null}
        {reason === "Other" ? (
          <Field
            accessibilityLabel="Additional details"
            multiline
            value={detail}
            onChangeText={setDetail}
            maxLength={1000}
            placeholder="Tell us more"
          />
        ) : null}
        {error ? <Notice message={error} error /> : null}
        <View style={{ flexDirection: "row", gap: 12 }}>
          <View style={{ flex: 1 }}>
            <Pill
              label={
                busy ? "Submitting…" : leave ? "Leave community" : "Report"
              }
              tone="red"
              disabled={busy || !reason}
              onPress={() => onSubmit(reason, detail.trim() || undefined)}
            />
          </View>
          <View style={{ flex: 1 }}>
            <Pill
              label="Cancel"
              tone="gray"
              disabled={busy}
              onPress={onClose}
            />
          </View>
        </View>
      </ScrollView>
    </BottomSheet>
  );
}
