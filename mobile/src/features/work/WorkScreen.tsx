import { useState } from "react";
import { Image, Pressable, ScrollView, View } from "react-native";
import { Text } from "@hatch/ui";
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuth } from "../../state/AuthProvider";
import { QueryBoundary } from "../../components/QueryBoundary";
import { BottomSheet } from "../../components/BottomSheet";
import { FIcon } from "../../components/FIcon";
import { useWorkFeed, useWorkLibrary } from "../../services/works.hooks";
import { WORK_SORTS, formatWorkCount } from "../../services/works";
import {
  C,
  Label,
  Pill,
  SearchField,
  WorkAuthor,
  WorkCover,
  WorkChips,
  Copy,
  Skeleton,
  Choice,
  GlyphButton,
} from "./workUi";
function Card({ work }: { work: any }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={"View work " + work.title}
      onPress={() => router.push(("/work/" + work.id) as any)}
      style={{
        padding: 16,
        gap: 12,
        borderBottomWidth: 1,
        borderBottomColor: C.line,
      }}
    >
      <WorkAuthor work={work} />
      <View style={{ gap: 4 }}>
        <Label size={20}>{work.title}</Label>
        {work.workVerified ? (
          <Text style={{ fontSize: 12, color: "#279d63" }}>
            ✓ Verified
            {work.workScore != null ? " · score " + work.workScore : " work"}
          </Text>
        ) : null}
        <Copy muted>
          {work.typeLabel} · {work.dateLabel}
        </Copy>
      </View>
      {work.summary ? <Copy>{work.summary}</Copy> : null}
      <WorkCover work={work} />
      <WorkChips
        blue
        items={work.intents
          .filter((i: any) => i.active)
          .map((i: any) => i.label)}
      />
      <WorkChips items={work.skills} />
      <View style={{ flexDirection: "row", alignItems: "center", gap: 24 }}>
        <View
          style={{
            borderRadius: 20,
            borderWidth: 1,
            borderColor: C.line,
            paddingHorizontal: 12,
            paddingVertical: 6,
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <FIcon name="workVouch" size={18} color={C.dark} />
            <Copy>Vouch · {formatWorkCount(work.vouchCount)}</Copy>
          </View>
        </View>
        <FIcon name="comment" size={20} color={C.muted} />
        <Copy muted>{formatWorkCount(work.commentCount)}</Copy>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
          <FIcon name="workViews" size={20} color={C.muted} />
          <Copy muted>{formatWorkCount(work.viewCount)}</Copy>
        </View>
      </View>
    </Pressable>
  );
}
function Results({
  result,
  search,
  tab,
  onExplore,
}: {
  result: any;
  search: string;
  tab: string;
  onExplore?: () => void;
}) {
  const works = result.data.works.filter((w: any) =>
    (w.title + " " + w.authorName + " " + w.skills.join(" "))
      .toLowerCase()
      .includes(search.toLowerCase()),
  );
  return (
    <ScrollView contentContainerStyle={{ flexGrow: 1, paddingBottom: 24 }}>
      {works.length ? (
        works.map((w: any) => <Card key={w.id} work={w} />)
      ) : (
        <View
          style={{
            flex: 1,
            minHeight: 420,
            alignItems: "center",
            justifyContent: "center",
            padding: 32,
            gap: 16,
          }}
        >
          <Image
            source={require("../../../assets/work/empty-work.png")}
            style={{ width: 280, height: 290 }}
            resizeMode="contain"
          />
          <Label size={24}>
            {search
              ? "No work found"
              : tab === "mine"
                ? "Show Your Work"
                : tab === "saved"
                  ? "Your saved work"
                  : "Explore what people are building"}
          </Label>
          <Copy muted>
            {search
              ? "Try another title, person, or skill."
              : tab === "mine"
                ? "Share your projects, tell your story, and let your work speak for itself."
                : tab === "saved"
                  ? "Save work you want to revisit."
                  : "Discover work from people and communities on Vinden."}
          </Copy>
          <Pill
            label={tab === "saved" ? "Explore Work" : "Add Work"}
            onPress={() =>
              tab === "saved" ? onExplore?.() : router.push("/work/new")
            }
          />
        </View>
      )}
      {result.hasNextPage ? (
        <View style={{ padding: 16 }}>
          <Pill
            tone="soft"
            label={result.isFetchingNextPage ? "Loading…" : "Load more"}
            disabled={result.isFetchingNextPage}
            onPress={() => result.fetchNextPage()}
          />
        </View>
      ) : null}
    </ScrollView>
  );
}
function Feed({ scope, sort, search }: any) {
  return (
    <Results
      result={useWorkFeed({ scope, sort })}
      search={search}
      tab="discover"
    />
  );
}
function Library({ tab, search, username, onExplore }: any) {
  return (
    <Results
      result={useWorkLibrary(tab, username)}
      search={search}
      tab={tab}
      onExplore={onExplore}
    />
  );
}
export default function WorkScreen() {
  const { user } = useAuth(),
    i = useSafeAreaInsets();
  const [tab, setTab] = useState("discover"),
    [scope, setScope] = useState("discover"),
    [sort, setSort] = useState("recommended"),
    [sheet, setSheet] = useState(false),
    [showSearch, setShowSearch] = useState(false),
    [search, setSearch] = useState("");
  return (
    <View style={{ flex: 1, backgroundColor: "white", paddingTop: i.top }}>
      <View
        style={{
          height: 49,
          flexDirection: "row",
          alignItems: "center",
          paddingHorizontal: 16,
          gap: 16,
          borderBottomWidth: 1,
          borderBottomColor: C.line,
        }}
      >
        {[
          { key: "discover", label: "Discover", icon: "eventDiscoverActive" },
          { key: "mine", label: "My Work", icon: "workLibrary" },
          { key: "saved", label: "Saved", icon: "bookmark" },
        ].map((t) => (
          <Pressable
            key={t.key}
            accessibilityRole="button"
            accessibilityLabel={t.label}
            onPress={() => setTab(t.key)}
            style={{
              flexDirection: "row",
              gap: 5,
              alignItems: "center",
              height: 49,
              borderBottomWidth: 2,
              borderBottomColor: tab === t.key ? C.blue : "transparent",
            }}
          >
            <FIcon
              name={t.icon as any}
              size={20}
              color={tab === t.key ? C.blueText : C.muted}
            />
            <Text
              style={{
                fontSize: 14,
                fontFamily: "Graphik-Medium",
                color: tab === t.key ? C.blueText : C.muted,
              }}
            >
              {t.label}
            </Text>
          </Pressable>
        ))}
        <View style={{ flex: 1 }} />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Search work"
          onPress={() => setShowSearch((v) => !v)}
        >
          <FIcon name="search" size={22} color={C.dark} />
        </Pressable>
      </View>
      {showSearch ? (
        <View style={{ padding: 16 }}>
          <SearchField
            label="Search work"
            value={search}
            onChangeText={setSearch}
          />
        </View>
      ) : null}
      <View
        style={{
          padding: 16,
          flexDirection: "row",
          alignItems: "center",
          gap: 8,
        }}
      >
        {tab === "discover" ? (
          <>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ gap: 12 }}
            >
              {[
                { key: "discover", label: "All" },
                { key: "following", label: "Following" },
                { key: "communities", label: "My Communities" },
              ].map((s) => (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={s.label}
                  key={s.key}
                  onPress={() => setScope(s.key)}
                  style={{
                    paddingHorizontal: 10,
                    paddingVertical: 4,
                    borderRadius: 20,
                    backgroundColor: scope === s.key ? "#eef4ff" : C.gray,
                    borderWidth: 1,
                    borderColor: scope === s.key ? "#b4caff" : C.line,
                  }}
                >
                  <Text
                    style={{
                      fontSize: 14,
                      color: scope === s.key ? C.blueText : C.muted,
                    }}
                  >
                    {s.label}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Sort feed"
              onPress={() => setSheet(true)}
            >
              <Text style={{ color: C.blueText, fontSize: 12 }}>
                {WORK_SORTS.find((s) => s.key === sort)?.label} ↓
              </Text>
            </Pressable>
          </>
        ) : (
          <>
            <Label>{tab === "mine" ? "My portfolio" : "Saved work"}</Label>
            <View style={{ flex: 1 }} />
            {tab === "mine" ? (
              <GlyphButton
                name="eventInfo"
                label="Work analytics"
                onPress={() => router.push("/work/analytics")}
              />
            ) : null}
            <Pill label="+ Add Work" onPress={() => router.push("/work/new")} />
          </>
        )}
      </View>
      <QueryBoundary key={tab + scope + sort} pending={<Skeleton />}>
        {tab === "discover" ? (
          <Feed scope={scope} sort={sort} search={search} />
        ) : (
          <Library
            tab={tab}
            username={user?.username || ""}
            search={search}
            onExplore={() => {
              setTab("discover");
              setSearch("");
            }}
          />
        )}
      </QueryBoundary>
      {tab === "discover" ? (
        <View style={{ position: "absolute", bottom: 16, right: 16 }}>
          <Pill label="+ Add Work" onPress={() => router.push("/work/new")} />
        </View>
      ) : null}
      <BottomSheet visible={sheet} onClose={() => setSheet(false)}>
        <View style={{ padding: 20, gap: 16 }}>
          <Label size={20}>Sort feed</Label>
          {WORK_SORTS.map((s, n) => (
            <Choice
              key={s.key}
              label={s.label}
              detail={["Ranked for you", "Chronological", "Peer signal"][n]}
              selected={sort === s.key}
              onPress={() => {
                setSort(s.key);
                setSheet(false);
              }}
            />
          ))}
        </View>
      </BottomSheet>
    </View>
  );
}
