import { ScrollView, View } from "react-native";
import { QueryBoundary } from "../../components/QueryBoundary";
import { router, useLocalSearchParams } from "expo-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { useAuth } from "../../state/AuthProvider";
import { useMyWorkAnalytics } from "../../services/works.hooks";
import { C, Header, Label, Copy, Skeleton, Pill } from "./workUi";
function Stat({
  label,
  value,
  sub,
}: {
  label: string;
  value: string;
  sub: string;
}) {
  return (
    <View
      style={{
        flex: 1,
        minHeight: 150,
        borderWidth: 1,
        borderColor: C.line,
        borderRadius: 16,
        padding: 16,
        gap: 12,
      }}
    >
      <Copy muted>{label}</Copy>
      <Label size={28}>{value}</Label>
      <Copy muted>{sub}</Copy>
    </View>
  );
}
function Body() {
  const { data: d } = useMyWorkAnalytics();
  const empty =
    !d.viewsThisWeek &&
    !d.viewsThisMonth &&
    !d.recruiterViewsThisWeek &&
    !d.trendingSkill;
  return (
    <ScrollView
      contentContainerStyle={{ padding: 16, paddingBottom: 40, gap: 16 }}
    >
      <View>
        <Label size={18}>This week</Label>
        <Copy muted>Your portfolio performance</Copy>
      </View>
      <View style={{ flexDirection: "row", gap: 12 }}>
        <Stat
          label="Portfolio views"
          value={(d.viewsThisWeek ?? 0).toLocaleString()}
          sub="Last 7 days"
        />
        <Stat
          label="Monthly views"
          value={(d.viewsThisMonth ?? 0).toLocaleString()}
          sub="Last 30 days"
        />
      </View>
      <View style={{ flexDirection: "row", gap: 12 }}>
        <Stat
          label="Recruiter interest"
          value={(d.recruiterViewsThisWeek ?? 0).toLocaleString()}
          sub="Recruiter views · 7 days"
        />
        <Stat
          label="Trending skill"
          value={d.trendingSkill || "—"}
          sub="Most vouched · 30 days"
        />
      </View>
      <View
        style={{
          padding: 16,
          borderRadius: 16,
          backgroundColor: "#edf3ff",
          gap: 8,
        }}
      >
        <Label>
          {empty ? "Your story starts here" : "Keep your portfolio growing"}
        </Label>
        <Copy>
          {empty
            ? "Publish your work and share it with your communities. Your views and skill signals will appear here."
            : "Share your work, explain your process, and invite thoughtful feedback from your peers."}
        </Copy>
      </View>
      <Label size={18}>About these insights</Label>
      {__DEV__ ? (
        <Pill
          label="Preview premium & match designs"
          tone="gray"
          onPress={() => router.push("/dev/work" as any)}
        />
      ) : null}
      <Copy muted>
        Views and recruiter interest reflect recorded activity. A trending skill
        appears when your work receives skill vouches.
      </Copy>
    </ScrollView>
  );
}
function WorkPerformance({ id }: { id: string }) {
  const { client } = useAuth();
  const { data } = useSuspenseQuery({
    queryKey: ["works", id, "analytics"],
    queryFn: () => client.get("/works/" + id + "/analytics"),
  });
  const totals = data.totals ?? {},
    daily = data.daily ?? [];
  const max = Math.max(1, ...daily.map((d: any) => d.views || 0));
  return (
    <ScrollView
      contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: 40 }}
    >
      <Label size={18}>Work performance</Label>
      <Copy muted>Recorded activity for this portfolio</Copy>
      <View style={{ flexDirection: "row", gap: 12 }}>
        <Stat label="Views" value={String(totals.views ?? 0)} sub="All time" />
        <Stat
          label="Skill vouches"
          value={String(totals.vouchCount ?? 0)}
          sub="Peer endorsements"
        />
      </View>
      <View style={{ flexDirection: "row", gap: 12 }}>
        <Stat
          label="Link clicks"
          value={String(totals.linkClicks ?? 0)}
          sub="External sources"
        />
        <Stat
          label="Recruiter views"
          value={String(totals.recruiterViews ?? 0)}
          sub="Recorded rollups"
        />
      </View>
      <Label>Portfolio views</Label>
      {daily.length ? (
        <View style={{ gap: 12 }}>
          {daily
            .slice(0, 14)
            .reverse()
            .map((d: any) => (
              <View key={d.statDate} style={{ gap: 4 }}>
                <Copy muted>
                  {String(d.statDate).slice(0, 10)} · {d.views} views
                </Copy>
                <View
                  style={{
                    height: 8,
                    borderRadius: 4,
                    backgroundColor: C.gray,
                  }}
                >
                  <View
                    style={{
                      height: 8,
                      borderRadius: 4,
                      backgroundColor: C.blue,
                      width: ((100 * (d.views || 0)) / max + "%") as any,
                    }}
                  />
                </View>
              </View>
            ))}
        </View>
      ) : (
        <Copy muted>
          Your daily chart appears once activity has been recorded.
        </Copy>
      )}
      <Label>Vouches by skill</Label>
      {(totals.vouchesBySkill ?? []).length ? (
        totals.vouchesBySkill.map((s: any) => (
          <View
            key={s.skill}
            style={{
              flexDirection: "row",
              justifyContent: "space-between",
              paddingVertical: 8,
            }}
          >
            <Copy>{s.skill}</Copy>
            <Label>{s.count}</Label>
          </View>
        ))
      ) : (
        <Copy muted>No skill vouches yet.</Copy>
      )}
    </ScrollView>
  );
}
export default function WorkAnalyticsScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  return (
    <View style={{ flex: 1, backgroundColor: "white" }}>
      <Header title="Creator Analytics" />
      <QueryBoundary pending={<Skeleton />}>
        {id ? <WorkPerformance id={id} /> : <Body />}
      </QueryBoundary>
    </View>
  );
}
