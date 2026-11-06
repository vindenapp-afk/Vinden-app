import { useState } from "react";
import {
  Image,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  Share,
  View,
} from "react-native";
import { Text } from "@hatch/ui";
import { router } from "expo-router";
import { createURL } from "expo-linking";
import * as Clipboard from "expo-clipboard";
import { QueryBoundary } from "../../components/QueryBoundary";
import { BottomSheet } from "../../components/BottomSheet";
import { FIcon } from "../../components/FIcon";
import { useAuth } from "../../state/AuthProvider";
import {
  useProfile,
  useTimeline,
} from "../../services/profile.hooks";
import { useBlockActions } from "../../services/settings.hooks";
import { useWorkLibrary } from "../../services/works.hooks";
import {
  fullName,
  compactCount,
  dateRange,
  activitySentence,
  entityRoute,
  EMPLOYMENT_LABELS,
} from "../../services/profile";
import { timeAgo } from "../../services/feed";
import { WorkAuthor, WorkCover, WorkChips } from "../work/workUi";
import {
  C,
  Header,
  GlyphButton,
  Label,
  Notice,
  Pill,
  Copy,
  Section,
  ReadMore,
  ProfileCover,
  RecordLogo,
  ProfileChips,
} from "./profileUi";
type Tab = "Activities" | "About" | "Work";
const tabs: Tab[] = ["Activities", "About", "Work"];
function About({ user, vouched }: { user: any; vouched: any[] }) {
  const skills = (user.skills ?? [])
      .map((s: any) => (typeof s === "string" ? s : s.skill))
      .filter(Boolean),
    links = (user.socialLinks ?? []).filter((l: any) =>
      /^https?:\/\//i.test(l.url),
    );
  return (
    <View style={{ padding: 16, gap: 28 }}>
      {user.aboutMe ? (
        <Section title="About Me">
          <ReadMore text={user.aboutMe} />
        </Section>
      ) : null}
      <Section title="Experience">
        {user.experiences?.length ? (
          user.experiences.map((e: any) => (
            <View key={e.id} style={{ flexDirection: "row", gap: 12 }}>
              <RecordLogo name={e.company || e.jobTitle} url={e.logoUrl} />
              <View style={{ flex: 1, gap: 2 }}>
                <Label>{e.jobTitle}</Label>
                <Copy>
                  {[e.company, EMPLOYMENT_LABELS[e.employmentType]]
                    .filter(Boolean)
                    .join(" · ")}
                </Copy>
                <Copy muted>
                  {dateRange(e.startDate, e.endDate, e.isCurrent)}
                </Copy>
                {e.location || e.workMode ? (
                  <Copy muted>
                    {[
                      e.location,
                      (
                        {
                          onsite: "On-site",
                          hybrid: "Hybrid",
                          remote: "Remote",
                        } as any
                      )[e.workMode],
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </Copy>
                ) : null}
                {e.description ? (
                  <ReadMore text={e.description} lines={3} />
                ) : null}
              </View>
            </View>
          ))
        ) : (
          <Copy muted>Nothing added yet.</Copy>
        )}
      </Section>
      <Section title="Education">
        {user.educations?.length ? (
          user.educations.map((e: any) => (
            <View key={e.id} style={{ flexDirection: "row", gap: 12 }}>
              <RecordLogo name={e.institution} url={e.logoUrl} />
              <View style={{ flex: 1, gap: 2 }}>
                <Label>{e.institution}</Label>
                <Copy>{[e.degree, e.course].filter(Boolean).join(" · ")}</Copy>
                <Copy muted>
                  {dateRange(e.startDate, e.endDate, e.isCurrent)}
                </Copy>
                {e.description ? (
                  <ReadMore text={e.description} lines={3} />
                ) : null}
              </View>
            </View>
          ))
        ) : (
          <Copy muted>Nothing added yet.</Copy>
        )}
      </Section>
      <Section title="Skills">
        {skills.length ? (
          <ProfileChips items={skills} />
        ) : (
          <Copy muted>Nothing added yet.</Copy>
        )}
      </Section>
      {vouched.length ? (
        <Section title="Vouched skills">
          {vouched.map((v) => (
            <Copy key={v.skill}>
              {v.skill} · {compactCount(v.voucherCount ?? v.vouchCount)}{" "}
              references
            </Copy>
          ))}
        </Section>
      ) : null}
      {links.length ? (
        <Section title="Social Links">
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
            {links.map((l: any) => (
              <Pressable
                key={l.platform}
                accessibilityRole="link"
                accessibilityLabel={"Open " + l.platform}
                onPress={() => Linking.openURL(l.url)}
                style={{
                  borderRadius: 6,
                  paddingHorizontal: 14,
                  paddingVertical: 10,
                  backgroundColor: C.gray,
                }}
              >
                <Label size={14}>
                  {l.platform === "linkedin"
                    ? "in"
                    : l.platform === "instagram"
                      ? "Instagram"
                      : l.platform === "github"
                        ? "GitHub"
                        : l.platform}
                </Label>
              </Pressable>
            ))}
          </View>
        </Section>
      ) : null}
    </View>
  );
}
function Work({ username, self }: { username: string; self: boolean }) {
  const q = useWorkLibrary("mine", username);
  return (
    <View>
      <View style={{ padding: 16 }}>
        <Section
          title="Works"
          right={
            self ? (
              <Pill
                label="+ Add Work"
                tone="soft"
                onPress={() => router.push("/work/new")}
              />
            ) : undefined
          }
        >
          <View />
        </Section>
      </View>
      {q.data.works.map((w: any) => (
        <View
          key={w.id}
          style={{
            padding: 16,
            gap: 12,
            borderBottomWidth: 1,
            borderBottomColor: C.line,
          }}
        >
          <WorkAuthor work={w} />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={"View work " + w.title}
            onPress={() => router.push(("/work/" + w.id) as any)}
            style={{ gap: 12 }}
          >
            <Label size={18}>{w.title}</Label>
            <Copy muted>
              {w.typeLabel} · {w.dateLabel}
            </Copy>
            {w.summary ? <Copy>{w.summary}</Copy> : null}
            {w.links
              ?.filter((l: any) => /^https?:\/\//i.test(l.url))
              .map((l: any, n: number) => (
                <Text key={n} style={{ fontSize: 14, color: C.blue }}>
                  {l.url}
                </Text>
              ))}
            {w.coverUrl || w.coverMediaId ? <WorkCover work={w} /> : null}
            <WorkChips
              blue
              items={w.intents
                .filter((i: any) => i.active)
                .map((i: any) => i.label)}
            />
            <WorkChips items={w.skills} />
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 20,
                flexWrap: "wrap",
              }}
            >
              <View
                style={{
                  borderWidth: 1,
                  borderColor: C.line,
                  borderRadius: 6,
                  paddingHorizontal: 12,
                  paddingVertical: 4,
                }}
              >
                <Copy>Vouch · {compactCount(w.vouchCount)}</Copy>
              </View>
              <View style={{ flexDirection: "row", gap: 4 }}>
                <FIcon name="comment" size={20} color={C.dark} />
                <Copy>{compactCount(w.commentCount)}</Copy>
              </View>
              <View style={{ flexDirection: "row", gap: 4 }}>
                <FIcon name="workViews" size={20} color={C.muted} />
                <Copy muted>{compactCount(w.viewCount)}</Copy>
              </View>
            </View>
          </Pressable>
        </View>
      ))}
      {!q.data.works.length ? (
        <View style={{ padding: 32, alignItems: "center", gap: 16 }}>
          <Image
            source={require("../../../assets/work/empty-work.png")}
            resizeMode="contain"
            style={{ width: 180, height: 180, marginBottom: 8 }}
          />
          <Label size={20}>No Work Created Yet</Label>
          <Copy muted>
            {self
              ? "Add your first project to get started."
              : "Published work will appear here."}
          </Copy>
          {self ? (
            <Pill label="+ New Work" onPress={() => router.push("/work/new")} />
          ) : null}
        </View>
      ) : null}
      {q.hasNextPage ? (
        <View style={{ padding: 16 }}>
          <Pill
            label={q.isFetchingNextPage ? "Loading…" : "Load more work"}
            tone="gray"
            disabled={q.isFetchingNextPage}
            onPress={() => q.fetchNextPage()}
          />
        </View>
      ) : null}
    </View>
  );
}
function Activities({ username, self }: { username: string; self: boolean }) {
  const q = useTimeline(username);
  return (
    <View>
      {q.data.activities.map((a: any) => {
        const route = entityRoute(a.entityType, a.entityId);
        return (
          <Pressable
            key={a.id}
            accessibilityRole="button"
            disabled={!route}
            onPress={() => route && router.push(route as any)}
            style={{
              padding: 16,
              gap: 6,
              borderBottomWidth: 1,
              borderBottomColor: C.line,
            }}
          >
            <Copy>{activitySentence(a, self ? "You" : "They")}</Copy>
            <Text style={{ fontSize: 12, lineHeight: 18, color: C.muted }}>
              {timeAgo(a.createdAt)}
            </Text>
            {route ? (
              <Text style={{ fontSize: 14, color: C.blue }}>
                View{" "}
                {a.entityType === "work" || a.entityType === "portfolio"
                  ? "work"
                  : a.entityType}
              </Text>
            ) : null}
          </Pressable>
        );
      })}
      {!q.data.activities.length ? (
        <View style={{ padding: 32, alignItems: "center" }}>
          <Copy muted>No activity yet.</Copy>
        </View>
      ) : null}
      {q.hasNextPage ? (
        <View style={{ padding: 16 }}>
          <Pill
            label={q.isFetchingNextPage ? "Loading…" : "Load more activity"}
            tone="gray"
            disabled={q.isFetchingNextPage}
            onPress={() => q.fetchNextPage()}
          />
        </View>
      ) : null}
    </View>
  );
}
function Profile({ username }: { username: string }) {
  const { user: me } = useAuth(),
    { data } = useProfile(username),
    user = data.user,
    self = user.id === me?.id || user.username === me?.username,
    actions = useBlockActions(username);
  const [tab, setTab] = useState<Tab>("About"),
    [sheet, setSheet] = useState<"options" | "block" | null>(null),
    [notice, setNotice] = useState(""),
    [error, setError] = useState("");
  const blocked = !!data.isBlocked;
  const currentJob = user.experiences?.find((e: any) => e.isCurrent);
  const currentSchool = user.educations?.find((e: any) => e.isCurrent);
  const headline =
    user.headline ||
    [
      currentSchool?.institution
        ? `Student at ${currentSchool.institution}`
        : "",
      currentJob?.company
        ? `${currentJob.jobTitle || "Works"} at ${currentJob.company}`
        : currentJob?.jobTitle,
    ]
      .filter(Boolean)
      .join(" · ");
  async function share(copy = false) {
    try {
      const url = createURL("/profile/" + encodeURIComponent(username));
      if (copy || Platform.OS === "web") {
        await Clipboard.setStringAsync(url);
        setNotice("Profile link copied.");
      } else await Share.share({ message: url });
    } catch (e: any) {
      setError(e.message);
    }
    setSheet(null);
  }
  return (
    <View style={{ flex: 1, backgroundColor: "white" }}>
      <Header
        title={"@" + username}
        fallback="/(tabs)/work"
        right={
          <GlyphButton
            name={self ? "settings" : "dots"}
            label={self ? "Settings" : "Profile options"}
            onPress={() =>
              self ? router.push("/settings") : setSheet("options")
            }
          />
        }
      />
      <ScrollView contentContainerStyle={{ paddingBottom: 32 }}>
        <ProfileCover user={user} />
        <View
          style={{
            paddingHorizontal: 16,
            paddingTop: 40,
            paddingBottom: 20,
            gap: 16,
          }}
        >
          <View
            style={{ flexDirection: "row", gap: 12, alignItems: "flex-start" }}
          >
            <View style={{ flex: 1, gap: 6 }}>
              <View
                style={{
                  flexDirection: "row",
                  gap: 8,
                  alignItems: "center",
                  flexWrap: "wrap",
                }}
              >
                <Label size={20}>{fullName(user)}</Label>
                {user.isHatchPro ? (
                  <View accessibilityLabel="Vinden Pro">
                    <FIcon name="profilePro" size={22} color="#d2a521" />
                  </View>
                ) : null}
                {user.isVerified ? (
                  <View accessibilityLabel="Verified profile">
                    <FIcon name="profileVerified" size={22} color={C.blue} />
                  </View>
                ) : null}
              </View>
              {headline ? (
                <Text style={{ fontSize: 16, lineHeight: 24, color: C.dark }}>
                  {headline}
                </Text>
              ) : null}
              {user.pronouns ? <Copy muted>{user.pronouns}</Copy> : null}
              {user.location ? (
                <View
                  style={{ flexDirection: "row", alignItems: "center", gap: 6 }}
                >
                  <FIcon name="profileLocation" size={18} color={C.muted} />
                  <Copy muted>{user.location}</Copy>
                </View>
              ) : null}
            </View>
            {self ? (
              <GlyphButton
                name="edit"
                label="Edit profile"
                soft
                onPress={() => router.push("/profile/edit")}
              />
            ) : null}
          </View>
          {!self && blocked ? (
            <Pill
              label={actions.unblock.isPending ? "Unblocking…" : "Unblock"}
              tone="gray"
              disabled={actions.unblock.isPending}
              onPress={() => {
                setError("");
                actions.unblock.mutate(user.id, {
                  onSuccess: () => setNotice("Profile unblocked."),
                  onError: (e: any) => setError(e.message),
                });
              }}
            />
          ) : null}
          <Notice message={notice} />
          <Notice message={error} error />
        </View>
        <View
          style={{
            height: 42,
            borderBottomWidth: 1,
            borderBottomColor: C.line,
          }}
        >
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ paddingHorizontal: 16, gap: 20 }}
          >
            {tabs
              .filter((t) => self || t !== "Activities")
              .map((t) => (
                <Pressable
                  key={t}
                  accessibilityRole="button"
                  accessibilityLabel={t + " profile tab"}
                  accessibilityState={{ selected: tab === t }}
                  onPress={() => setTab(t)}
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 5,
                    borderBottomWidth: 2,
                    borderBottomColor: tab === t ? C.blue : "transparent",
                  }}
                >
                  <FIcon
                    name={
                      t === "Activities"
                        ? "layers"
                        : t === "About"
                          ? "user"
                          : tab === t
                            ? "profileWorkActive"
                            : "profileWork"
                    }
                    size={18}
                    color={tab === t ? C.blue : C.muted}
                  />
                  <Text
                    style={{
                      fontSize: 14,
                      fontFamily: "Graphik-Medium",
                      color: tab === t ? C.blue : C.muted,
                    }}
                  >
                    {t}
                  </Text>
                </Pressable>
              ))}
          </ScrollView>
        </View>
        <QueryBoundary key={username + "-" + tab}>
          {tab === "About" ? (
            <About user={user} vouched={data.vouchedSkills ?? []} />
          ) : tab === "Work" ? (
            <Work username={username} self={self} />
          ) : (
            <Activities username={username} self={self} />
          )}
        </QueryBoundary>
      </ScrollView>
      <BottomSheet
        visible={!!sheet}
        onClose={() => !actions.block.isPending && setSheet(null)}
      >
        <View style={{ padding: 20, gap: 16 }}>
          <Label size={20}>
            {sheet === "block"
              ? "Block " + fullName(user) + "?"
              : "Profile options"}
          </Label>
          {sheet === "block" ? (
            <>
              <Copy muted>
                Their work and comments will be hidden from you. You can unblock them in
                Privacy & Visibility.
              </Copy>
              <Pill
                label={actions.block.isPending ? "Blocking…" : "Confirm block"}
                tone="red"
                disabled={actions.block.isPending}
                onPress={() =>
                  actions.block.mutate(user.id, {
                    onSuccess: () => {
                      setSheet(null);
                      setNotice("Profile blocked.");
                    },
                    onError: (e: any) => setError(e.message),
                  })
                }
              />
            </>
          ) : (
            <>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
                <Pill label="Share" tone="soft" onPress={() => share()} />
                <Pill
                  label="Copy Link"
                  tone="soft"
                  onPress={() => share(true)}
                />
                {!blocked ? (
                  <Pill
                    label="Block"
                    tone="red"
                    onPress={() => setSheet("block")}
                  />
                ) : null}
              </View>
              <Copy muted>
                Email and phone details are private. Profile mute and report
                actions are not available yet.
              </Copy>
            </>
          )}
          <Notice message={error} error />
          <Pill
            label="Cancel"
            tone="gray"
            disabled={actions.block.isPending}
            onPress={() => setSheet(null)}
          />
        </View>
      </BottomSheet>
    </View>
  );
}
export default function ProfileScreen({
  usernameParam,
}: {
  usernameParam?: string;
}) {
  const { user } = useAuth(),
    username =
      usernameParam && usernameParam !== "me" ? usernameParam : user?.username;
  if (!username)
    return (
      <View
        style={{
          flex: 1,
          backgroundColor: "white",
          padding: 24,
          justifyContent: "center",
          gap: 16,
        }}
      >
        <Label>Finish setting up your profile</Label>
        <Copy muted>Complete onboarding to choose your username.</Copy>
        <Pill
          label="Back to Work"
          onPress={() => router.replace("/(tabs)/work")}
        />
      </View>
    );
  return (
    <QueryBoundary key={username}>
      <Profile username={username} />
    </QueryBoundary>
  );
}
