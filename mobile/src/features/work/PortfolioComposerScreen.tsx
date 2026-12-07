import { useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { router } from "expo-router";
import { WorkBlock } from "./WorkDetailScreen";
import { useAuth } from "../../state/AuthProvider";
import {
  useCreatePortfolio,
  useUpdatePortfolio,
} from "../../services/content.hooks";
import { useMediaUpload } from "../../services/media.hooks";
import { githubErrorMessage, type GithubRepo } from "@hatch/api/github";
import { useGithubRepos, useGithubStatus } from "@hatch/api/github.hooks";
import { pickImage, type PickedImage } from "../../utils/pickImage";
import {
  WORK_TYPES,
  WORK_INTENT_TYPES,
  VISIBILITY_OPTIONS,
  PORTFOLIO_LINK_FIELDS,
} from "../../services/content";
import {
  C,
  Header,
  Label,
  Copy,
  Pill,
  Field,
  Notice,
  Choice,
  WorkChips,
  WorkCover,
  WorkAuthor,
} from "./workUi";
type Block = {
  blockType: string;
  contentText: string;
  mediaId?: string;
  meta?: Record<string, unknown>;
};
const GITHUB_SOURCE = "GitHub project";

/** Repositories shared with the Vinden GitHub App; the commit is locked at publish. */
function GithubRepoChoices({
  repoId,
  setRepoId,
}: {
  repoId: string;
  setRepoId: (id: string) => void;
}) {
  const status = useGithubStatus();
  const s = status.data;
  const repos = useGithubRepos(!!s?.connected);
  if (status.isPending) return <Copy muted>Checking GitHub…</Copy>;
  if (status.isError || !s) return <Copy muted>Could not check your GitHub connection.</Copy>;
  if (!s.configured) return <Copy muted>GitHub projects are not available yet.</Copy>;
  if (!s.connected)
    return (
      <>
        <Copy muted>
          {s.status === "revoked" ? "Your GitHub access expired. " : ""}
          Connect GitHub from the Vinden web app (Settings, GitHub), then come back.
        </Copy>
        <Pill label="GitHub settings" onPress={() => router.push("/settings/github" as any)} />
      </>
    );
  const full = s.projects.used >= s.projects.limit;
  if (repos.isPending) return <Copy muted>Loading repositories…</Copy>;
  if (repos.isError) return <Copy muted>{githubErrorMessage(repos.error)}</Copy>;
  return (
    <>
      {repos.data.items.map((r: GithubRepo) => (
        <Choice
          key={r.id}
          label={r.fullName}
          detail={`${r.private ? "Private" : "Public"} · ${r.defaultBranch}`}
          selected={repoId === r.id}
          onPress={() => (full && repoId !== r.id ? undefined : setRepoId(repoId === r.id ? "" : r.id))}
        />
      ))}
      {repos.data.items.length === 0 ? (
        <Copy muted>No repositories shared with Vinden yet.</Copy>
      ) : null}
      <Copy muted>
        {full
          ? `You have used all ${s.projects.limit} free project submissions.`
          : `${s.projects.used} of ${s.projects.limit} free project submissions used. The latest commit is locked when you publish and cannot be changed later.`}
      </Copy>
    </>
  );
}

const sources = [
  {
    label: GITHUB_SOURCE,
    detail: "A repository you shared with the Vinden GitHub App",
    key: "",
  },
  {
    label: "Figma",
    detail: "Design files, prototypes, and case studies",
    key: "figmaUrl",
  },
  {
    label: "Write a case study",
    detail: "Tell the story of your work",
    key: "",
  },
  {
    label: "URL / Article",
    detail: "An article, document, or presentation",
    key: "docsUrl",
  },
  {
    label: "Video",
    detail: "A demo or walkthrough on YouTube",
    key: "youtubeUrl",
  },
];
export default function PortfolioComposerScreen({
  initial,
}: {
  initial?: any;
}) {
  const create = useCreatePortfolio(),
    update = useUpdatePortfolio(initial?.id || ""),
    upload = useMediaUpload(),
    { client, user } = useAuth();
  const [step, setStep] = useState(initial ? 1 : 0),
    [source, setSource] = useState(initial ? "Write a case study" : ""),
    [title, setTitle] = useState<string>(initial?.title || ""),
    [summary, setSummary] = useState<string>(initial?.shortDescription || ""),
    [skills, setSkills] = useState<string>((initial?.skills || []).join(", ")),
    [type, setType] = useState<string>(initial?.workType || "case_study"),
    [visibility, setVisibility] = useState<string>(
      initial?.visibility || "everyone",
    ),
    [links, setLinks] = useState<Record<string, string>>(() =>
      Object.fromEntries(
        [
          ...PORTFOLIO_LINK_FIELDS.map((f) => f.key),
          "dribbbleUrl",
          "dribbbleProfileUrl",
        ]
          .filter((k) => initial?.[k])
          .map((k) => [k, initial[k]]),
      ),
    ),
    [blocks, setBlocks] = useState<Block[]>(() =>
      (initial?.blocks || []).map((b: any) => ({
        blockType: b.blockType,
        contentText: b.contentText || "",
        mediaId: b.mediaId || undefined,
        meta: b.meta || undefined,
      })),
    ),
    [intents, setIntents] = useState<string[]>(
      (initial?.intents || []).map((i: any) => i.intentType),
    ),
    [details, setDetails] = useState<Record<string, string>>(() =>
      Object.fromEntries(
        (initial?.intents || []).map((i: any) => [
          i.intentType,
          i.detail || "",
        ]),
      ),
    ),
    [error, setError] = useState(""),
    [cover, setCover] = useState<PickedImage | null>(null),
    [coverId, setCoverId] = useState<string | undefined>(initial?.coverMediaId),
    [busy, setBusy] = useState(false),
    [createdId, setCreatedId] = useState(""),
    [communities, setCommunities] = useState<string[]>([]),
    [repoId, setRepoId] = useState("");
  const [startDate, setStartDate] = useState<string>(
    String(initial?.startDate || "").slice(0, 10),
  );
  const [endDate, setEndDate] = useState<string>(
    String(initial?.endDate || "").slice(0, 10),
  );
  const [isCurrent, setIsCurrent] = useState<boolean>(
    initial?.isCurrent || false,
  );
  const [selfProject, setSelfProject] = useState<boolean>(
    initial?.selfProject || false,
  );
  const [projectTitle, setProjectTitle] = useState("");
  const [projectCategory, setProjectCategory] = useState("other");
  const joined = useQuery({
    queryKey: ["communities", "mine", "work-composer"],
    queryFn: () => client.get("/communities/mine"),
  });
  const communityList = joined.data?.communities ?? joined.data?.items ?? [];
  const skillList = [
    ...new Set(
      skills
        .split(",")
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean),
    ),
  ];
  const selectedSource = sources.find((s) => s.label === source);
  const preview = {
    title,
    typeLabel: WORK_TYPES.find((t) => t.key === type)?.label,
    coverColor: "#8962cc",
    coverUrl: cover?.uri,
    authorName:
      [user?.firstName, user?.lastName].filter(Boolean).join(" ") ||
      user?.username ||
      "You",
    authorAvatarUrl: user?.avatarUrl,
    authorUsername: user?.username,
  };
  const githubRepoId = source === GITHUB_SOURCE && repoId ? repoId : "";
  async function submit(status: "draft" | "published") {
    if (githubRepoId && status === "draft") {
      setError("A GitHub project is locked when you publish. Publish the work to submit it.");
      return;
    }
    if (!title.trim()) {
      setError("Give your work a title.");
      setStep(1);
      return;
    }
    if (skillList.length > 10) {
      setError("Choose up to 10 skills.");
      setStep(1);
      return;
    }
    if (
      (startDate && !/^\d{4}-\d{2}-\d{2}$/.test(startDate)) ||
      (endDate && !/^\d{4}-\d{2}-\d{2}$/.test(endDate)) ||
      (!isCurrent && startDate && endDate && endDate <= startDate)
    ) {
      setError("Use YYYY-MM-DD dates, with the end date after the start date.");
      setStep(1);
      return;
    }
    for (const [key, url] of Object.entries(links)) {
      if (url.trim() && !/^https?:\/\/\S+$/i.test(url.trim())) {
        setError(
          "Enter a valid http or https URL for " + key.replace("Url", "") + ".",
        );
        setStep(0);
        return;
      }
    }
    setBusy(true);
    setError("");
    try {
      let mediaId = coverId;
      if (cover && !mediaId) {
        mediaId = (
          await upload.mutateAsync({ file: cover.blob, kind: "post_media" })
        ).mediaId;
        setCoverId(mediaId);
      }
      const body = {
        ...(initial
          ? Object.fromEntries(
              ["isCurrent", "selfProject", "contributorUserIds"]
                .filter((k) => initial[k] != null)
                .map((k) => [
                  k,
                  k.endsWith("Date")
                    ? String(initial[k]).slice(0, 10)
                    : initial[k],
                ]),
            )
          : {}),
        ...(initial?.project?.id ? { projectId: initial.project.id } : {}),
        ...(projectTitle.trim()
          ? {
              newProject: {
                title: projectTitle.trim(),
                category: projectCategory,
              },
            }
          : {}),
        ...(startDate ? { startDate } : {}),
        ...(!isCurrent && endDate ? { endDate } : {}),
        isCurrent,
        selfProject,
        title: title.trim(),
        shortDescription: summary.trim(),
        workType: type,
        visibility,
        status,
        skills: skillList,
        intents: intents.map((intentType) => ({
          intentType,
          detail: details[intentType]?.trim() || undefined,
        })),
        blocks: blocks
          .filter(
            (b) =>
              b.blockType === "divider" ||
              b.mediaId ||
              b.meta ||
              b.contentText.trim(),
          )
          .map((b, ordinal) => ({ ...b, ordinal })),
        ...(mediaId ? { coverMediaId: mediaId } : {}),
        ...(githubRepoId ? { githubRepoId } : {}),
        ...Object.fromEntries(
          Object.entries(links)
            .filter(([, v]) => v.trim())
            .map(([k, v]) => [k, v.trim()]),
        ),
      };
      const res = createdId
        ? { id: createdId }
        : initial
          ? { ...(await update.mutateAsync(body)), id: initial.id }
          : await create.mutateAsync(body);
      const id = res.id ?? res.postId;
      if (!id) throw new Error("The server did not return a work ID.");
      setCreatedId(id);
      if (status === "published" && communities.length) {
        const current = await client.get("/portfolios/" + id);
        if (current.status !== "published") {
          setError(
            "Work created. Community sharing becomes available after verification. Open your work to continue.",
          );
          return;
        }
        const shared = await client.post("/works/" + id + "/share", {
          communityIds: communities,
        });
        const failed = (shared.results ?? []).filter(
          (r: any) => !["shared", "already_shared"].includes(r.status),
        );
        if (failed.length) {
          setError(
            "Work created, but some communities could not receive it. Open your work to review.",
          );
          return;
        }
      }
      router.replace(("/work/" + id) as any);
    } catch (e: any) {
      setError(e.message || "Could not save your work.");
    } finally {
      setBusy(false);
    }
  }
  function next() {
    setError("");
    if (step === 0 && !source) {
      setError("Choose where your work lives.");
      return;
    }
    if (step === 1 && (!title.trim() || skillList.length > 10)) {
      setError("Add a title and choose up to 10 skills.");
      return;
    }
    setStep((s) => Math.min(4, s + 1));
  }
  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: "white" }}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <Header
        title={initial ? "Edit Work" : "Add Work"}
        close
        right={
          <Pill
            label="Save"
            tone="gray"
            disabled={busy || !!createdId}
            onPress={() =>
              submit(initial?.status === "published" ? "published" : "draft")
            }
          />
        }
      />
      <View style={{ padding: 16, gap: 8 }}>
        <View style={{ flexDirection: "row", gap: 4 }}>
          {sources.map((_, n) => (
            <View
              key={n}
              style={{
                flex: 1,
                height: 4,
                borderRadius: 4,
                backgroundColor: n <= step ? C.blue : C.gray,
              }}
            />
          ))}
        </View>
        <Copy muted>
          Step {step + 1} of 5 ·{" "}
          {["Source", "Details", "Intent", "Communities", "Review"][step]}
        </Copy>
      </View>
      <ScrollView
        contentContainerStyle={{ padding: 16, paddingBottom: 32, gap: 16 }}
      >
        <Notice message={error} error />
        {createdId ? (
          <Pill
            label="Open your work"
            onPress={() => router.replace(("/work/" + createdId) as any)}
          />
        ) : null}
        {step === 0 ? (
          <>
            <Label size={18}>Where does this work live?</Label>
            {sources.map((s) => (
              <Choice
                key={s.label}
                label={s.label}
                detail={s.detail}
                selected={source === s.label}
                onPress={() => setSource(s.label)}
              />
            ))}
            {source === GITHUB_SOURCE ? (
              <GithubRepoChoices repoId={repoId} setRepoId={setRepoId} />
            ) : null}
            {selectedSource?.key ? (
              <Field
                accessibilityLabel="Source URL"
                value={links[selectedSource.key] || ""}
                placeholder="https://…"
                autoCapitalize="none"
                onChangeText={(v) =>
                  setLinks((p) => ({ ...p, [selectedSource.key]: v }))
                }
              />
            ) : null}
            <Copy muted>
              Supported links can be reviewed by Vinden verification after
              publishing.
            </Copy>
          </>
        ) : null}
        {step === 1 ? (
          <>
            <Label>Work title</Label>
            <Field
              accessibilityLabel="Work title"
              value={title}
              maxLength={50}
              placeholder="Give your work a name"
              onChangeText={setTitle}
              style={{ borderRadius: 8 }}
            />
            <Copy muted>{title.length}/50</Copy>
            <Label>Description</Label>
            <Field
              accessibilityLabel="Work description"
              value={summary}
              maxLength={100}
              multiline
              placeholder="What did you build, and why?"
              onChangeText={setSummary}
            />
            <Copy muted>{summary.length}/100</Copy>
            <Label>Skills demonstrated</Label>
            <Field
              accessibilityLabel="Work skills"
              value={skills}
              placeholder="UI/UX, research, prototyping"
              onChangeText={setSkills}
            />
            <WorkChips items={skillList} />
            <Label>Work type</Label>
            <View style={{ gap: 8 }}>
              {WORK_TYPES.map((t) => (
                <Choice
                  key={t.key}
                  label={t.label}
                  selected={type === t.key}
                  onPress={() => setType(t.key)}
                />
              ))}
            </View>
            <Pill
              label={cover ? "Replace cover image" : "Add cover image"}
              tone="soft"
              onPress={async () => {
                try {
                  const p = await pickImage();
                  if (p) {
                    setCover(p);
                    setCoverId(undefined);
                  }
                } catch (e: any) {
                  setError(e.message);
                }
              }}
            />
            {cover ? <WorkCover work={preview} /> : null}
            <Label>Work editor</Label>
            {(initial?.intents || []).some(
              (i: any) => i.status === "filled",
            ) ? (
              <Notice message="Saving this work rebuilds its intents. Closed intents will reopen." />
            ) : null}
            {blocks.map((b, n) => (
              <View
                key={n}
                style={{
                  borderWidth: 1,
                  borderColor: C.line,
                  borderRadius: 8,
                  padding: 12,
                  gap: 8,
                }}
              >
                <Label size={14}>{b.blockType}</Label>
                {b.blockType !== "divider" ? (
                  <Field
                    multiline
                    value={b.contentText}
                    accessibilityLabel={"Block " + (n + 1)}
                    onChangeText={(v) =>
                      setBlocks((old) =>
                        old.map((item, i) =>
                          i === n ? { ...item, contentText: v } : item,
                        ),
                      )
                    }
                  />
                ) : null}
                <View style={{ flexDirection: "row", gap: 8 }}>
                  <Pill
                    label="Move up"
                    tone="gray"
                    disabled={n === 0}
                    onPress={() =>
                      setBlocks((old) => {
                        const next = [...old];
                        [next[n - 1], next[n]] = [next[n], next[n - 1]];
                        return next;
                      })
                    }
                  />
                  <Pill
                    label="Remove"
                    tone="gray"
                    onPress={() =>
                      setBlocks((old) => old.filter((_, i) => i !== n))
                    }
                  />
                </View>
              </View>
            ))}
            <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
              {["heading", "paragraph", "list", "code", "link", "divider"].map(
                (blockType) => (
                  <Pill
                    key={blockType}
                    label={"+ " + blockType}
                    tone="soft"
                    onPress={() =>
                      setBlocks((old) => [
                        ...old,
                        { blockType, contentText: "" },
                      ])
                    }
                  />
                ),
              )}
            </View>
            <Pill
              label="+ Image"
              tone="soft"
              disabled={busy}
              onPress={async () => {
                setError("");
                setBusy(true);
                try {
                  const picked = await pickImage();
                  if (picked) {
                    const result = await upload.mutateAsync({
                      file: picked.blob,
                      kind: "post_media",
                    });
                    setBlocks((old) => [
                      ...old,
                      {
                        blockType: "image",
                        contentText: "",
                        mediaId: result.mediaId,
                      },
                    ]);
                  }
                } catch (e: any) {
                  setError(e.message || "Could not upload the image.");
                } finally {
                  setBusy(false);
                }
              }}
            />
            <Label>Visibility</Label>
            <Label>Dates</Label>
            <Field
              accessibilityLabel="Work start date"
              placeholder="Start date · YYYY-MM-DD"
              value={startDate}
              onChangeText={setStartDate}
            />
            <Choice
              label="I am currently working on this"
              selected={isCurrent}
              onPress={() => setIsCurrent((v) => !v)}
            />
            {!isCurrent ? (
              <Field
                accessibilityLabel="Work end date"
                placeholder="End date · YYYY-MM-DD"
                value={endDate}
                onChangeText={setEndDate}
              />
            ) : null}
            <Choice
              label="Self project"
              selected={selfProject}
              onPress={() => setSelfProject((v) => !v)}
            />
            {!initial?.project?.id ? (
              <>
                <Label>Project (optional)</Label>
                <Field
                  accessibilityLabel="Project name"
                  placeholder="Create a project for this work"
                  value={projectTitle}
                  maxLength={120}
                  onChangeText={setProjectTitle}
                />
                {projectTitle
                  ? [
                      "open_source",
                      "academic",
                      "company",
                      "startup",
                      "other",
                    ].map((category) => (
                      <Choice
                        key={category}
                        label={category.replace("_", " ")}
                        selected={projectCategory === category}
                        onPress={() => setProjectCategory(category)}
                      />
                    ))
                  : null}
              </>
            ) : (
              <Copy muted>Project: {initial.project.title}</Copy>
            )}
            {VISIBILITY_OPTIONS.map((v) => (
              <Choice
                key={v.key}
                label={v.label}
                selected={visibility === v.key}
                onPress={() => setVisibility(v.key)}
              />
            ))}
            <Label>Additional links</Label>
            {PORTFOLIO_LINK_FIELDS.map((f) => (
              <Field
                key={f.key}
                accessibilityLabel={f.label + " URL"}
                value={links[f.key] || ""}
                placeholder={f.placeholder}
                autoCapitalize="none"
                onChangeText={(v) => setLinks((p) => ({ ...p, [f.key]: v }))}
              />
            ))}
          </>
        ) : null}
        {step === 2 ? (
          <>
            <Label size={18}>What do you want next?</Label>
            <Copy muted>
              Help people understand how they can support your work.
            </Copy>
            {WORK_INTENT_TYPES.map((i) => (
              <View key={i.key} style={{ gap: 8 }}>
                <Choice
                  label={i.label}
                  selected={intents.includes(i.key)}
                  onPress={() =>
                    setIntents((old) =>
                      old.includes(i.key)
                        ? old.filter((k) => k !== i.key)
                        : [...old, i.key],
                    )
                  }
                />
                {intents.includes(i.key) ? (
                  <Field
                    accessibilityLabel={i.label + " detail"}
                    placeholder="Add details (optional)"
                    maxLength={120}
                    value={details[i.key] || ""}
                    onChangeText={(v) =>
                      setDetails((p) => ({ ...p, [i.key]: v }))
                    }
                  />
                ) : null}
              </View>
            ))}
          </>
        ) : null}
        {step === 3 ? (
          <>
            <Label size={18}>Share to your communities</Label>
            <Copy muted>
              Choose up to 5 communities. Public work can be shared after
              verification.
            </Copy>
            {visibility !== "everyone" ? (
              <Copy muted>
                Change visibility to Everyone to share this work.
              </Copy>
            ) : joined.isError ? (
              <>
                <Copy muted>Could not load your communities.</Copy>
                <Pill label="Try again" onPress={() => joined.refetch()} />
              </>
            ) : joined.isPending ? (
              <Copy muted>Loading communities…</Copy>
            ) : communityList.length ? (
              communityList.map((c: any) => (
                <Choice
                  key={c.id}
                  label={c.name}
                  selected={communities.includes(c.id)}
                  onPress={() => {
                    if (visibility !== "everyone") return;
                    setCommunities((old) =>
                      old.includes(c.id)
                        ? old.filter((id) => id !== c.id)
                        : old.length < 5
                          ? [...old, c.id]
                          : old,
                    );
                  }}
                />
              ))
            ) : (
              <Copy muted>
                Join a community to share your work with its members.
              </Copy>
            )}
          </>
        ) : null}
        {step === 4 ? (
          <>
            <Label size={18}>Review & publish</Label>
            {blocks.map((b, n) => (
              <WorkBlock
                key={n}
                block={{
                  ...b,
                  kind: b.blockType,
                  text: b.contentText,
                  url: b.meta?.url,
                }}
              />
            ))}
            <View
              style={{
                padding: 16,
                borderWidth: 1,
                borderColor: C.line,
                borderRadius: 8,
                gap: 16,
              }}
            >
              <WorkAuthor work={preview} />
              <Label size={20}>{title}</Label>
              <Copy>{summary}</Copy>
              <WorkCover work={preview} />
              <WorkChips items={skillList} />
              <WorkChips
                blue
                items={WORK_INTENT_TYPES.filter((i) =>
                  intents.includes(i.key),
                ).map((i) => i.label)}
              />
              <Copy muted>
                {VISIBILITY_OPTIONS.find((v) => v.key === visibility)?.label} ·{" "}
                {blocks.length} content blocks
              </Copy>
            </View>
            <Copy muted>
              Verification begins after publishing. Selected communities will be
              shared only when this work is eligible.
            </Copy>
          </>
        ) : null}
      </ScrollView>
      <View
        style={{
          padding: 16,
          borderTopWidth: 1,
          borderTopColor: C.line,
          flexDirection: "row",
          justifyContent: "space-between",
        }}
      >
        <Pill
          label="Back"
          tone="gray"
          disabled={step === 0 || busy || !!createdId}
          onPress={() => setStep((s) => s - 1)}
        />
        <Pill
          label={busy ? "Saving…" : step === 4 ? "Publish Work" : "Continue"}
          disabled={busy || !!createdId}
          onPress={() => (step === 4 ? submit("published") : next())}
        />
      </View>
    </KeyboardAvoidingView>
  );
}
