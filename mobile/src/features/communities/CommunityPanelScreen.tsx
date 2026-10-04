import { CommunityForm } from "./NewCommunityScreen";
import { useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { router } from "expo-router";
import { Text } from "@hatch/ui";
import Svg, { Circle, Polyline } from "react-native-svg";
import { QueryBoundary } from "../../components/QueryBoundary";
import { BottomSheet } from "../../components/BottomSheet";
import {
  useCommunity,
  useCommunityMembers,
  useCommunityAdmin,
  useJoinRequests,
  useCommunityReports,
  useCommunityAnalytics,
} from "../../services/communities.hooks";
import {
  C,
  Chips,
  Header,
  Label,
  MemberRow,
  Notice,
  Pill,
  RoleBadge,
} from "./communityUi";
function RoleSummary({ id }: { id: string }) {
  const { data, hasNextPage } = useCommunityMembers(id);
  const { data: community } = useCommunity(id);
  return (
    <View
      style={{
        padding: 16,
        gap: 16,
        borderTopWidth: 1,
        borderTopColor: C.line,
      }}
    >
      <Label size={20}>Roles</Label>
      {data.members
        .filter((m: any) => m.role !== "member")
        .map((m: any) => (
          <MemberRow
            key={m.id}
            member={m}
            right={<RoleBadge role={m.role} />}
          />
        ))}
      {community.myRole === "admin" ? (
        <Pill
          label="Edit roles"
          tone="gray"
          onPress={() => router.push(`/community/${id}/roles` as any)}
        />
      ) : null}
      <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
        <Label>Members</Label>
        <Pill
          label="+ Invite"
          tone="soft"
          onPress={() => router.push(`/community/${id}/invite` as any)}
        />
      </View>
      {data.members.slice(0, 3).map((m: any) => (
        <MemberRow key={m.id} member={m} />
      ))}
      <Pill
        label={hasNextPage ? "View all members" : "View members"}
        tone="gray"
        onPress={() => router.push(`/community/${id}/members`)}
      />
    </View>
  );
}
function Moderator({ id }: { id: string }) {
  const requests = useJoinRequests(id);
  const reports = useCommunityReports(id);
  const admin = useCommunityAdmin(id);
  const [confirm, setConfirm] = useState<any>(null);
  const [error, setError] = useState("");
  const reportRows = reports.data || [];
  return (
    <View>
      <View style={{ padding: 16, gap: 16 }}>
        <Label size={20}>Join Requests ({requests.data?.length || 0})</Label>
        {requests.isPending ? (
          <Notice message="Loading requests…" />
        ) : requests.isError ? (
          <Notice error message={requests.error.message} />
        ) : !requests.data?.length ? (
          <Notice message="No pending join requests." />
        ) : (
          requests.data.map((r: any) => (
            <View
              key={r.requestId}
              style={{
                borderWidth: 1,
                borderColor: C.line,
                borderRadius: 8,
                padding: 12,
                gap: 12,
              }}
            >
              <Label>{r.user?.firstName || "Member"}</Label>
              <Text style={{ color: C.muted, fontSize: 13 }}>
                Requested {new Date(r.createdAt).toLocaleDateString()}
              </Text>
              <View style={{ flexDirection: "row", gap: 12 }}>
                <Pill
                  label="Approve"
                  disabled={admin.approveJoin.isPending}
                  onPress={() => admin.approveJoin.mutate(r.requestId)}
                />
                <Pill
                  label="Decline"
                  disabled={admin.declineJoin.isPending}
                  tone="gray"
                  onPress={() => admin.declineJoin.mutate(r.requestId)}
                />
              </View>
            </View>
          ))
        )}
        {admin.approveJoin.error || admin.declineJoin.error ? (
          <Notice
            error
            message={
              (admin.approveJoin.error || admin.declineJoin.error)?.message ||
              "Action failed."
            }
          />
        ) : null}
      </View>
      {reports.isError ? (
        <View style={{ padding: 16 }}>
          <Notice error message={reports.error.message} />
        </View>
      ) : (
        ["post", "comment", "profile", "event"].map((type) => {
          const rows = reportRows.filter((r: any) => r.entityType === type);
          return (
            <View
              key={type}
              style={{
                padding: 16,
                gap: 16,
                borderTopWidth: 1,
                borderTopColor: C.line,
              }}
            >
              <Label size={20}>
                {type === "profile"
                  ? "Flagged Users"
                  : type === "post"
                    ? "Reported Posts"
                    : type === "comment"
                      ? "Reported comments"
                      : "Reported Events"}{" "}
                ({rows.length})
              </Label>
              {reports.isPending ? (
                <Notice message="Loading reports…" />
              ) : !rows.length ? (
                <Notice message="Nothing reported right now." />
              ) : (
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={{ gap: 16 }}
                >
                  {rows.map((r: any) => (
                    <View
                      key={r.reportId}
                      style={{
                        width: 280,
                        borderWidth: 1,
                        borderColor: C.line,
                        borderRadius: 12,
                        padding: 16,
                        gap: 12,
                        backgroundColor:
                          type === "comment" ? "#fff6f8" : "#fff",
                      }}
                    >
                      <Label>{r.reason}</Label>
                      <Text
                        style={{ fontSize: 16, lineHeight: 24, color: C.dark }}
                      >
                        {r.snapshot?.contentText ||
                          r.snapshot?.title ||
                          [r.snapshot?.firstName, r.snapshot?.lastName]
                            .filter(Boolean)
                            .join(" ") ||
                          r.detail ||
                          "Reported content"}
                      </Text>
                      <View style={{ flexDirection: "row", gap: 12 }}>
                        <Pill
                          label={
                            type === "profile"
                              ? "Remove User"
                              : "Remove " +
                                type[0].toUpperCase() +
                                type.slice(1)
                          }
                          tone="red"
                          onPress={() => {
                            setError("");
                            setConfirm(r);
                          }}
                        />
                        <Pill
                          label="Dismiss"
                          disabled={admin.actionReport.isPending}
                          tone="gray"
                          onPress={() =>
                            admin.actionReport.mutate({
                              reportId: r.reportId,
                              action: "dismiss",
                            })
                          }
                        />
                      </View>
                    </View>
                  ))}
                </ScrollView>
              )}
            </View>
          );
        })
      )}
      {admin.actionReport.error ? (
        <View style={{ padding: 16 }}>
          <Notice error message={admin.actionReport.error.message} />
        </View>
      ) : null}
      <QueryBoundary>
        <RoleSummary id={id} />
      </QueryBoundary>
      <BottomSheet
        visible={!!confirm}
        onClose={() => !admin.actionReport.isPending && setConfirm(null)}
      >
        <View style={{ padding: 16, gap: 16 }}>
          <Label size={20}>Remove reported content?</Label>
          <Notice message="This removes the reported item from this community." />
          {error ? <Notice error message={error} /> : null}
          <Pill
            label={
              admin.actionReport.isPending ? "Removing…" : "Confirm removal"
            }
            tone="red"
            disabled={admin.actionReport.isPending}
            onPress={async () => {
              try {
                await admin.actionReport.mutateAsync({
                  reportId: confirm.reportId,
                  action: "remove",
                });
                setConfirm(null);
              } catch (e) {
                setError(e instanceof Error ? e.message : "Removal failed.");
              }
            }}
          />
          <Pill
            label="Cancel"
            tone="gray"
            disabled={admin.actionReport.isPending}
            onPress={() => setConfirm(null)}
          />
        </View>
      </BottomSheet>
    </View>
  );
}
function Stat({
  label,
  value,
  blue = false,
}: {
  label: string;
  value: any;
  blue?: boolean;
}) {
  return (
    <View
      style={{
        flex: 1,
        minWidth: 120,
        borderWidth: 1,
        borderColor: blue ? "#bde0fc" : "#bae5ca",
        backgroundColor: blue ? "#e4f3ff" : "#e4f6eb",
        borderRadius: 8,
        padding: 12,
        gap: 8,
      }}
    >
      <Text style={{ fontSize: 13, color: "#58636a" }}>{label}</Text>
      <Label size={20}>{value ?? "—"}</Label>
    </View>
  );
}
function Analyst({ id }: { id: string }) {
  const [range, setRange] = useState("30");
  const q = useCommunityAnalytics(id, range);
  const d = q.data;
  const m = d?.memberMetrics || {};
  const e = d?.engagement || {};
  const values = (m.growthSeries || []).map((v: any) => v.activity || 0);
  const max = Math.max(...values, 1);
  const points = values.map(
    (v: number, i: number) =>
      `${12 + (i * 276) / Math.max(values.length - 1, 1)},${100 - (v / max) * 80}`,
  );
  return (
    <View style={{ padding: 16, gap: 20 }}>
      <Chips
        options={[
          { key: "7", label: "7 Days" },
          { key: "30", label: "30 Days" },
          { key: "90", label: "90 Days" },
          { key: "all", label: "All Time" },
        ]}
        selected={[range]}
        onSelect={setRange}
      />
      {q.isPending ? (
        <Notice message="Loading analytics…" />
      ) : q.isError ? (
        <Notice error message={q.error.message} />
      ) : (
        <>
          <Label>Member Analytics</Label>
          <View style={{ flexDirection: "row", gap: 12 }}>
            <Stat label="Total Members" value={m.currentMemberCount} />
            <Stat label="New Members" value={m.joined} />
          </View>
          <Stat label="Members Left" value={m.left} blue />
          <View
            style={{
              borderWidth: 1,
              borderColor: C.line,
              borderRadius: 8,
              padding: 12,
              gap: 16,
            }}
          >
            <Label>Member Activity</Label>
            {values.length ? (
              <Svg viewBox="0 0 300 120" width="100%" height={140}>
                <Polyline
                  points={points.join(" ")}
                  stroke={C.blue}
                  strokeWidth={2}
                  fill="none"
                />
                {points.map((p: string, i: number) => (
                  <Circle
                    key={i}
                    cx={Number(p.split(",")[0])}
                    cy={Number(p.split(",")[1])}
                    r={3}
                    stroke={C.blue}
                    fill="#fff"
                  />
                ))}
              </Svg>
            ) : (
              <Notice message="No activity recorded yet." />
            )}
          </View>
          <Label>Engagement Analytics</Label>
          <View style={{ flexDirection: "row", gap: 12 }}>
            <Stat label="Posts" value={e.postsCreated} />
            <Stat label="Reactions" value={e.reactions} />
          </View>
          <View style={{ flexDirection: "row", gap: 12 }}>
            <Stat label="Comments" value={e.comments} />
            <Stat label="Events" value={e.eventsCreated} />
          </View>
          <Stat
            label="Most active day"
            value={d?.mostActiveDay?.date ?? "—"}
            blue
          />
          <View
            style={{
              borderWidth: 1,
              borderColor: C.line,
              borderRadius: 8,
              padding: 12,
              gap: 16,
            }}
          >
            <Label>Weekly Engagement</Label>
            <View
              style={{
                height: 100,
                flexDirection: "row",
                alignItems: "flex-end",
                gap: 10,
              }}
            >
              {(d?.weeklyActivity || []).map((v: number, i: number) => (
                <View
                  key={i}
                  style={{
                    flex: 1,
                    height: Math.max(
                      4,
                      (v / Math.max(...d.weeklyActivity, 1)) * 100,
                    ),
                    backgroundColor: "#a4d6ff",
                    borderRadius: 8,
                  }}
                />
              ))}
            </View>
            <View
              style={{ flexDirection: "row", justifyContent: "space-between" }}
            >
              {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((day) => (
                <Text key={day} style={{ fontSize: 11, color: C.muted }}>
                  {day}
                </Text>
              ))}
            </View>
          </View>
          <Label>Event Analytics</Label>
          <Stat label="Event RSVPs" value={e.rsvps} />
          <Label>Top Posts</Label>
          {d?.topPosts?.length ? (
            d.topPosts.map((p: any) => (
              <Pressable
                key={p.id}
                onPress={() => router.push(`/posts/${p.id}/comments`)}
                style={{
                  padding: 12,
                  borderWidth: 1,
                  borderColor: C.line,
                  borderRadius: 8,
                }}
              >
                <Text style={{ fontSize: 16, lineHeight: 24, color: C.dark }}>
                  {p.contentText || "Untitled post"}
                </Text>
                <Text style={{ color: C.muted, fontSize: 14, marginTop: 8 }}>
                  {p.likeCount || 0} reactions
                </Text>
              </Pressable>
            ))
          ) : (
            <Notice message="No top posts yet." />
          )}
          <Label>Top Contributors</Label>
          {d?.topContributors?.length ? (
            d.topContributors.map((u: any, i: number) => (
              <MemberRow
                key={u.userId || i}
                member={{ ...u, name: u.name || u.username || "Member" }}
              />
            ))
          ) : (
            <Notice message="No contributors yet." />
          )}
        </>
      )}
      <QueryBoundary>
        <RoleSummary id={id} />
      </QueryBoundary>
    </View>
  );
}
function Panel({ id }: { id: string }) {
  const { data: c } = useCommunity(id);
  const tabs =
    c.myRole === "admin"
      ? ["Admin", "Moderator", "Analyst"]
      : c.myRole === "moderator"
        ? ["Moderator"]
        : c.myRole === "analyst"
          ? ["Analyst"]
          : [];
  const [tab, setTab] = useState(tabs[0]);
  const [add, setAdd] = useState(false);
  const tabsRow = (
    <View
      style={{
        flexDirection: "row",
        gap: 20,
        paddingHorizontal: 16,
        borderBottomWidth: 1,
        borderBottomColor: C.line,
      }}
    >
      {tabs.map((t) => (
        <Pressable
          key={t}
          accessibilityRole="button"
          onPress={() => setTab(t)}
          style={{
            height: 44,
            justifyContent: "center",
            borderBottomWidth: 1,
            borderBottomColor: t === tab ? C.blue : "transparent",
          }}
        >
          <Text
            style={{
              fontSize: 14,
              fontFamily: "Graphik-Medium",
              color: t === tab ? C.blue : C.muted,
            }}
          >
            {t}
          </Text>
        </Pressable>
      ))}
    </View>
  );
  if (tab === "Admin" && c.myRole === "admin")
    return <CommunityForm id={id} initial={c} headerExtra={tabsRow} />;
  return (
    <View style={{ flex: 1, backgroundColor: "#fff" }}>
      <Header
        title={c.name}
        close
        right={
          c.myRole === "admin" || c.myRole === "moderator" ? (
            <Pill label="Add" onPress={() => setAdd(true)} />
          ) : undefined
        }
      />
      {!tabs.length ? (
        <View style={{ padding: 16 }}>
          <Notice message="Only community admins, moderators and analysts can open this panel." />
        </View>
      ) : (
        <>
          <View
            style={{
              flexDirection: "row",
              gap: 20,
              paddingHorizontal: 16,
              borderBottomWidth: 1,
              borderBottomColor: C.line,
            }}
          >
            {tabs.map((t) => (
              <Pressable
                key={t}
                accessibilityRole="button"
                onPress={() => setTab(t)}
                style={{
                  height: 44,
                  justifyContent: "center",
                  borderBottomWidth: 1,
                  borderBottomColor: t === tab ? C.blue : "transparent",
                }}
              >
                <Text
                  style={{
                    fontSize: 14,
                    fontFamily: "Graphik-Medium",
                    color: t === tab ? C.blue : C.muted,
                  }}
                >
                  {t}
                </Text>
              </Pressable>
            ))}
          </View>
          <ScrollView>
            {tab === "Admin" ? (
              <View style={{ padding: 16, gap: 20 }}>
                <Label size={20}>Community Settings</Label>
                <Pill
                  label="Edit community settings"
                  tone="soft"
                  onPress={() => router.push(`/community/${id}/edit` as any)}
                />
                <QueryBoundary>
                  <RoleSummary id={id} />
                </QueryBoundary>
              </View>
            ) : tab === "Moderator" ? (
              <Moderator id={id} />
            ) : (
              <Analyst id={id} />
            )}
          </ScrollView>
        </>
      )}
      <BottomSheet visible={add} onClose={() => setAdd(false)}>
        <View style={{ padding: 16, gap: 12 }}>
          <Pill
            label="+ Create Post as Community"
            onPress={() => {
              setAdd(false);
              router.push(
                `/posts/new?community=${id}&communityName=${encodeURIComponent(c.name)}` as any,
              );
            }}
          />
          {c.eventsEnabled ? (
            <Pill
              label="Host Event"
              tone="soft"
              onPress={() => {
                setAdd(false);
                router.push(`/community/${id}/event` as any);
              }}
            />
          ) : null}
        </View>
      </BottomSheet>
    </View>
  );
}
export default function CommunityPanelScreen({ id }: { id: string }) {
  return (
    <QueryBoundary>
      <Panel id={id} />
    </QueryBoundary>
  );
}
