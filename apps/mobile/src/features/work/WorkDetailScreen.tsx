import { useEffect, useState } from "react";
import {
  Image,
  Platform,
  Linking,
  Pressable,
  ScrollView,
  Share,
  View,
} from "react-native";
import { Text } from "../../ui";
import { router } from "expo-router";
import { createURL } from "expo-linking";
import { setStringAsync } from "expo-clipboard";
import { useQuery } from "@tanstack/react-query";
import WorkOwnerActions from "./WorkOwnerActions";
import WorkComments from "./WorkComments";
import InterviewEntry from "./InterviewEntry";
import { QueryBoundary } from "../../components/QueryBoundary";
import { BottomSheet } from "../../components/BottomSheet";
import { useAuth } from "../../state/AuthProvider";
import {
  useWork,
  useWorkVouches,
  useWorkActions,
} from "../../services/works.hooks";
import {
  useVerification,
  useRequestVerification,
} from "../../services/verification.hooks";
import {
  verificationStateLabel,
  isVerificationBusy,
} from "../../services/verification";
import {
  C,
  Header,
  Label,
  Copy,
  Pill,
  Field,
  Notice,
  WorkAuthor,
  WorkCover,
  WorkChips,
  Skeleton,
  Choice,
} from "./workUi";
function Vouches({ id }: { id: string }) {
  const q = useWorkVouches(id);
  return (
    <View style={{ gap: 16 }}>
      {q.data.vouches.length ? (
        q.data.vouches.map((v: any, n: number) => (
          <View
            key={v.id || n}
            style={{
              paddingBottom: 12,
              borderBottomWidth: 1,
              borderBottomColor: C.line,
            }}
          >
            <Label>
              {[v.voucher?.firstName, v.voucher?.lastName]
                .filter(Boolean)
                .join(" ") ||
                v.voucher?.username ||
                "Member"}
            </Label>
            <Copy muted>Vouched for {v.skill}</Copy>
            {v.note ? <Copy>{v.note}</Copy> : null}
          </View>
        ))
      ) : (
        <Copy muted>No vouches yet. Back a skill this work demonstrates.</Copy>
      )}
      {q.hasNextPage ? (
        <Pill
          label="More vouches"
          tone="soft"
          disabled={q.isFetchingNextPage}
          onPress={() => q.fetchNextPage()}
        />
      ) : null}
    </View>
  );
}
export function WorkBlock({ block: b }: { block: any }) {
  const cached = useQuery<string>({
    queryKey: ["media", "url", b.mediaId || "none"],
    queryFn: async () => "",
    enabled: false,
  });
  const mediaUrl = b.url || cached.data;
  if (b.kind === "divider")
    return (
      <View style={{ height: 1, backgroundColor: C.line, marginVertical: 8 }} />
    );
  if (b.kind === "heading") return <Label size={20}>{b.text}</Label>;
  if (b.kind === "image" && mediaUrl)
    return (
      <Image
        source={{ uri: mediaUrl }}
        style={{ width: "100%", height: 220, borderRadius: 8 }}
        resizeMode="contain"
      />
    );
  if (b.kind === "image" || b.kind === "file")
    return (
      <View style={{ padding: 16, borderRadius: 8, backgroundColor: C.gray }}>
        <Copy>{b.text || "Attached " + b.kind}</Copy>
        {b.url ? (
          <Pill
            label="Open attachment"
            onPress={() => Linking.openURL(b.url)}
          />
        ) : (
          <Copy muted>Attachment preview unavailable</Copy>
        )}
      </View>
    );
  if (["link", "embed", "button"].includes(b.kind)) {
    const url = b.url || b.text;
    return (
      <Pressable
        onPress={() => /^https?:\/\//i.test(url) && Linking.openURL(url)}
      >
        <Text style={{ color: C.blueText, fontSize: 16, lineHeight: 24 }}>
          {b.text || url}
        </Text>
      </Pressable>
    );
  }
  if (b.kind === "list")
    return (
      <View style={{ gap: 6 }}>
        {b.text.split("\n").map((t: string, n: number) => (
          <Copy key={n}>• {t}</Copy>
        ))}
      </View>
    );
  if (b.kind === "code")
    return (
      <View
        style={{ padding: 16, borderRadius: 8, backgroundColor: "#f4f5f7" }}
      >
        <Text
          selectable
          style={{ fontFamily: "monospace", fontSize: 13, lineHeight: 20 }}
        >
          {b.text}
        </Text>
      </View>
    );
  return b.text ? <Copy>{b.text}</Copy> : null;
}
function WorkView({ id }: { id: string }) {
  const { user, client } = useAuth(),
    { data: w } = useWork(id),
    { vouch, unvouch, toggleSave } = useWorkActions(id);
  const { data: report } = useVerification(id),
    request = useRequestVerification(id);
  const own = w.authorId === user?.id;
  useEffect(() => {
    if (!own)
      client
        .post("/works/" + id + "/view", { source: "direct" })
        .catch(() => {});
  }, [client, id, own]);
  const [sheet, setSheet] = useState(false),
    [selected, setSelected] = useState<string[]>([]),
    [note, setNote] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [done, setDone] = useState(false);
  const [feedback, setFeedback] = useState("");
  async function submit() {
    setBusy(true);
    setError("");
    let remaining = [...selected];
    try {
      for (const skill of selected) {
        await vouch.mutateAsync({
          skill: skill.toLowerCase(),
          note: note.trim() || undefined,
        });
        remaining = remaining.filter((s) => s !== skill);
        setSelected(remaining);
      }
      setDone(true);
    } catch (e: any) {
      setError(
        e.status === 429
          ? "You have reached the vouch limit. Try again later."
          : e.message ||
              "Could not submit your vouch. Your remaining choices are kept.",
      );
    } finally {
      setBusy(false);
    }
  }
  const share = async () => {
    try {
      const url = createURL("/work/" + id);
      if (Platform.OS === "web") {
        await setStringAsync(url);
        setFeedback("Work link copied.");
      } else await Share.share({ message: w.title + "\n" + url });
    } catch (e: any) {
      setError(e.message);
    }
  };
  return (
    <View style={{ flex: 1, backgroundColor: "white" }}>
      <Header
        title={w.typeLabel}
        right={<Pill label="Share" tone="gray" onPress={share} />}
      />
      <ScrollView contentContainerStyle={{ paddingBottom: 32 }}>
        <View style={{ padding: 16, gap: 16 }}>
          <WorkCover work={w} />
          <Pressable
            onPress={() =>
              w.authorUsername &&
              router.push(("/profile/" + w.authorUsername) as any)
            }
          >
            <WorkAuthor work={w} />
          </Pressable>
          <Label size={22}>{w.title}</Label>
          <Text
            style={{
              fontSize: 12,
              color: report?.verified ? "#279d63" : C.muted,
            }}
          >
            {verificationStateLabel(report)}
          </Text>
          <Copy muted>
            {w.dateLabel} · {w.viewCount} views
          </Copy>
          <WorkChips
            blue
            items={w.intents
              .filter((i: any) => i.status === "open")
              .map((i: any) => i.label)}
          />
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {!own ? (
              <Pill
                label={
                  w.myVouchedSkills.length ? "Vouch another skill" : "✓ Vouch"
                }
                disabled={!w.skills.length}
                tone="soft"
                onPress={() => {
                  setSheet(true);
                  setDone(false);
                  setError("");
                }}
              />
            ) : null}
            <Pill
              label={w.commentCount + " Comments"}
              tone="gray"
              onPress={() => router.push(("/posts/" + id + "/comments") as any)}
            />
            <Pill
              label={w.isSaved ? "Saved" : "Save"}
              tone="gray"
              disabled={toggleSave.isPending}
              onPress={() => {
                setError("");
                toggleSave.mutate(undefined, {
                  onError: (e: any) => setError(e.message),
                });
              }}
            />
          </View>
          <WorkChips items={w.skills} />
          {w.summary ? <Copy>{w.summary}</Copy> : null}
          {w.links.map((l: any) => (
            <Pressable key={l.url} onPress={() => Linking.openURL(l.url)}>
              <Text style={{ color: C.blueText, fontSize: 16, lineHeight: 24 }}>
                {l.label} ↗
              </Text>
            </Pressable>
          ))}
          <Notice message={sheet ? "" : error} error />
          <Notice message={feedback} />
          {w.blocks.map((b: any) => (
            <WorkBlock key={b.key} block={b} />
          ))}
          {own ? (
            <View
              style={{
                padding: 16,
                gap: 12,
                borderRadius: 8,
                borderWidth: 1,
                borderColor: C.line,
              }}
            >
              <Label>Work verification</Label>
              <WorkOwnerActions work={w} />
              <Copy muted>{verificationStateLabel(report)}</Copy>
              {!report?.verified ? (
                <Pill
                  label={
                    isVerificationBusy(report) || request.isPending
                      ? "Verifying…"
                      : "Request verification"
                  }
                  disabled={isVerificationBusy(report) || request.isPending}
                  onPress={() =>
                    request.mutate(undefined, {
                      onError: (e: any) => setError(e.message),
                    })
                  }
                />
              ) : null}
              <Pill
                label="Creator Analytics"
                tone="soft"
                onPress={() => router.push("/work/analytics")}
              />
            </View>
          ) : null}
          {own && w.submission ? <InterviewEntry id={id} /> : null}
          {!own && w.myVouchedSkills.length ? (
            <View style={{ gap: 8 }}>
              <Label>Your vouches</Label>
              {w.myVouchedSkills.map((s: string) => (
                <Pill
                  key={s}
                  label={"Remove " + s + " vouch"}
                  tone="gray"
                  disabled={unvouch.isPending}
                  onPress={() =>
                    unvouch.mutate(s, {
                      onError: (e: any) => setError(e.message),
                    })
                  }
                />
              ))}
            </View>
          ) : null}
        </View>
        <View
          style={{
            borderTopWidth: 8,
            borderTopColor: "#f5f5f7",
            padding: 16,
            gap: 16,
          }}
        >
          <Label>Skill vouches · {w.vouchCount}</Label>
          <QueryBoundary>
            <Vouches id={id} />
          </QueryBoundary>
        </View>
        <View
          style={{ padding: 16, borderTopWidth: 8, borderTopColor: "#f5f5f7" }}
        >
          <QueryBoundary>
            <WorkComments id={id} />
          </QueryBoundary>
        </View>
      </ScrollView>
      <BottomSheet visible={sheet} onClose={() => !busy && setSheet(false)}>
        <ScrollView contentContainerStyle={{ padding: 20, gap: 16 }}>
          {done ? (
            <View
              style={{ alignItems: "center", gap: 16, paddingVertical: 20 }}
            >
              <View
                style={{
                  width: 64,
                  height: 64,
                  borderRadius: 32,
                  backgroundColor: "#e8f8ed",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Text style={{ fontSize: 36, color: "#279d63" }}>✓</Text>
              </View>
              <Label size={20}>Thanks for vouching!</Label>
              <Copy muted>
                Your vouch helps this work get the recognition it deserves.
              </Copy>
              <Pill label="Done" onPress={() => setSheet(false)} />
            </View>
          ) : (
            <>
              <Label size={18}>What are you vouching for?</Label>
              <Copy muted>Pick the skill(s) this work demonstrates.</Copy>
              <View style={{ gap: 8 }}>
                {w.skills
                  .filter(
                    (s: string) => !w.myVouchedSkills.includes(s.toLowerCase()),
                  )
                  .map((s: string) => (
                    <Choice
                      key={s}
                      label={s}
                      selected={selected.includes(s)}
                      onPress={() =>
                        !busy &&
                        setSelected((old) =>
                          old.includes(s)
                            ? old.filter((v) => v !== s)
                            : [...old, s],
                        )
                      }
                    />
                  ))}
              </View>
              <Field
                accessibilityLabel="Vouch note"
                placeholder="Add a note (optional)"
                multiline
                maxLength={140}
                value={note}
                editable={!busy}
                onChangeText={setNote}
              />
              <Copy muted>{140 - note.length} characters remaining</Copy>
              <Notice message={error} error />
              <View
                style={{
                  flexDirection: "row",
                  justifyContent: "space-between",
                }}
              >
                <Pill
                  label="Cancel"
                  disabled={busy}
                  tone="gray"
                  onPress={() => setSheet(false)}
                />
                <Pill
                  label={busy ? "Submitting…" : "Submit Vouch"}
                  disabled={busy || !selected.length}
                  onPress={submit}
                />
              </View>
            </>
          )}
        </ScrollView>
      </BottomSheet>
    </View>
  );
}
export default function WorkDetailScreen({ id }: { id: string }) {
  return (
    <QueryBoundary key={id} pending={<Skeleton />}>
      <WorkView id={id} />
    </QueryBoundary>
  );
}
