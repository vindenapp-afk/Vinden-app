import { useState } from "react";
import { ScrollView, View } from "react-native";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { router } from "expo-router";
import { useAuth } from "../../state/AuthProvider";
import { BottomSheet } from "../../components/BottomSheet";
import { C, Label, Copy, Pill, Choice, Notice } from "./workUi";
export default function WorkOwnerActions({ work }: { work: any }) {
  const { client } = useAuth(),
    qc = useQueryClient();
  const [open, setOpen] = useState(false),
    [selected, setSelected] = useState<string[]>([]),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState(""),
    [error, setError] = useState(false);
  const joined = useQuery({
    queryKey: ["communities", "mine", "work-share"],
    queryFn: () => client.get("/communities/mine"),
    enabled: open,
  });
  const shares = useQuery({
    queryKey: ["works", work.id, "shares"],
    queryFn: () => client.get("/works/" + work.id + "/shares"),
    enabled: open,
  });
  const list = joined.data?.communities ?? joined.data?.items ?? [];
  const already = (shares.data?.shares ?? []).map((s: any) => s.communityId);
  const editable =
    work.status !== "published" ||
    Date.now() - new Date(work.createdAt).getTime() <= 4 * 60 * 60 * 1000;
  async function submit() {
    setBusy(true);
    setMessage("");
    setError(false);
    try {
      const res = await client.post("/works/" + work.id + "/share", {
        communityIds: selected,
      });
      const failed = (res.results ?? []).filter(
        (r: any) => !["shared", "already_shared"].includes(r.status),
      );
      setSelected(failed.map((r: any) => r.communityId));
      setError(!!failed.length);
      setMessage(
        failed.length
          ? "Some communities could not receive this work. Retry the remaining selections."
          : "Work shared with your communities.",
      );
      await qc.invalidateQueries({ queryKey: ["works", work.id, "shares"] });
      await qc.invalidateQueries({ queryKey: ["works", "feed"] });
    } catch (e: any) {
      setError(true);
      setMessage(e.message || "Could not share this work.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <View style={{ gap: 12 }}>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        <Pill
          label="Edit Work"
          tone="gray"
          disabled={!editable}
          onPress={() => router.push(("/work/" + work.id + "/edit") as any)}
        />
        <Pill
          label="Work performance"
          tone="soft"
          onPress={() => router.push(("/work/analytics?id=" + work.id) as any)}
        />
        <Pill
          label="Share to communities"
          tone="soft"
          disabled={
            work.status !== "published" || work.raw.visibility !== "everyone"
          }
          onPress={() => {
            setOpen(true);
            setMessage("");
          }}
        />
      </View>
      {!editable ? (
        <Copy muted>The editing window for published work has closed.</Copy>
      ) : null}
      {work.status !== "published" ? (
        <Copy muted>
          Community sharing is available once verification passes.
        </Copy>
      ) : null}
      <BottomSheet visible={open} onClose={() => !busy && setOpen(false)}>
        <ScrollView contentContainerStyle={{ padding: 20, gap: 16 }}>
          <Label size={18}>Share to your communities</Label>
          <Copy muted>Choose up to 5 communities.</Copy>
          <Notice message={message} error={error} />
          {joined.isPending || shares.isPending ? (
            <Copy muted>Loading communities…</Copy>
          ) : joined.isError || shares.isError ? (
            <Pill
              label="Try again"
              onPress={() => {
                joined.refetch();
                shares.refetch();
              }}
            />
          ) : list.length ? (
            list.map((c: any) => (
              <Choice
                key={c.id}
                label={c.name + (already.includes(c.id) ? " · Shared" : "")}
                selected={selected.includes(c.id) || already.includes(c.id)}
                onPress={() => {
                  if (busy || already.includes(c.id)) return;
                  setSelected((old) =>
                    old.includes(c.id)
                      ? old.filter((s) => s !== c.id)
                      : old.length < 5
                        ? [...old, c.id]
                        : old,
                  );
                }}
              />
            ))
          ) : (
            <Copy muted>You have no joined communities yet.</Copy>
          )}
          <View
            style={{ flexDirection: "row", justifyContent: "space-between" }}
          >
            <Pill
              label="Cancel"
              tone="gray"
              disabled={busy}
              onPress={() => setOpen(false)}
            />
            <Pill
              label={busy ? "Sharing…" : "Share Work"}
              disabled={busy || !selected.length}
              onPress={submit}
            />
          </View>
        </ScrollView>
      </BottomSheet>
    </View>
  );
}
