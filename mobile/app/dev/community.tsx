import { useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { Redirect, useLocalSearchParams } from "expo-router";
import { Text } from "@hatch/ui";
import { CircleAvatar } from "../../src/features/home/homeUi";
import {
  C,
  Chips,
  Header,
  Label,
  Notice,
  Pill,
} from "../../src/features/communities/communityUi";
const people = [
  ["Riya Sharma", "React", "24", true],
  ["Marcus Oduya", "TypeScript", "15", false],
  ["Ananya Mehta", "React Native", "11", false],
  ["Lena Koh", "System design", "31", true],
  ["Dev Patel", "Webflow", "2", false],
  ["Sofia Marin", "AI/ML", "9", false],
] as const;
/** Isolated design preview: sample reputation/work metadata has no community API contract. */
export default function CommunityDesignPreview() {
  const { frame = "reputation" } = useLocalSearchParams<{ frame?: string }>();
  const [following, setFollowing] = useState<string[]>([]);
  const [note, setNote] = useState("");
  if (!__DEV__) return <Redirect href="/" />;
  return (
    <View style={{ flex: 1, backgroundColor: "#fff" }}>
      <Header
        title={
          frame === "pro"
            ? "Vinden Pro"
            : frame === "work"
              ? "React India"
              : "React India · Members"
        }
      />
      <View style={{ paddingHorizontal: 16 }}>
        <Notice message="Design preview · sample data" />
      </View>
      <ScrollView contentContainerStyle={{ paddingBottom: 24 }}>
        {frame === "pro" ? (
          <View style={{ padding: 16, gap: 24, backgroundColor: "#f6f1e6" }}>
            <View style={{ alignItems: "center", gap: 24 }}>
              <CircleAvatar name="Community" size={100} color="#dac341" />
              <Label size={24}>Create your own community.</Label>
              <Label size={24}>Lead the conversation.</Label>
              <Text
                style={{
                  textAlign: "center",
                  fontSize: 16,
                  lineHeight: 24,
                  color: C.dark,
                }}
              >
                Upgrade to Pro to build and manage communities that bring people
                together around shared goals, skills, and interests.
              </Text>
            </View>
            <View
              style={{
                borderWidth: 1,
                borderColor: "#e8c72d",
                borderRadius: 16,
                padding: 16,
                gap: 20,
                backgroundColor: "#f7efd3",
              }}
            >
              <Label size={20}>Posting &amp; Community Tools</Label>
              {[
                "Create Communities",
                "Community Moderation",
                "Community Analytics",
                "Community Events",
                "Community Guidelines",
                "Invite via DM",
              ].map((v) => (
                <Label key={v}>🏆 {v}</Label>
              ))}
            </View>
            <Pill
              label="Upgrade Now"
              onPress={() =>
                setNote("Upgrade checkout is not connected in this preview.")
              }
            />
            {note ? <Notice message={note} /> : null}
          </View>
        ) : frame === "work" ? (
          <View>
            <View style={{ padding: 16, gap: 8 }}>
              <Label size={20}>React India</Label>
              <Text style={{ fontSize: 14, color: C.muted }}>
                12.4K members · 380 works shared
              </Text>
              <View
                style={{
                  flexDirection: "row",
                  justifyContent: "space-between",
                  marginTop: 16,
                }}
              >
                <Label size={20}>Shared work</Label>
                <Text style={{ fontSize: 16, color: C.blue }}>
                  ↕ Most Vouched
                </Text>
              </View>
            </View>
            {[
              [
                "Riya Sharma",
                "Realtime Collab Whiteboard — CRDT engine",
                "24",
                "Verified · score 87",
                "Need collaborators · Backend Dev",
                "React",
              ],
              [
                "Sofia Marin",
                "Nova AI Stylist — multichannel fashion agent",
                "19",
                "Verified · score 87",
                "Looking for investors",
                "AI/ML",
              ],
              [
                "Ananya Mehta",
                "Habit tracker app in React Native",
                "6",
                "Verifying…",
                "Looking for beta testers",
                "React Native",
              ],
            ].map((row) => (
              <View
                key={row[0]}
                style={{
                  padding: 16,
                  gap: 16,
                  borderBottomWidth: 1,
                  borderBottomColor: C.line,
                }}
              >
                <View
                  style={{
                    flexDirection: "row",
                    gap: 12,
                    alignItems: "center",
                  }}
                >
                  <CircleAvatar name={row[0]} size={40} />
                  <Label>{row[0]}</Label>
                </View>
                <Label size={20}>{row[1]}</Label>
                <Text
                  style={{
                    alignSelf: "flex-start",
                    borderRadius: 20,
                    paddingHorizontal: 12,
                    paddingVertical: 5,
                    fontSize: 14,
                    color: "#00834a",
                    backgroundColor: "#e5f5ec",
                  }}
                >
                  {row[3]}
                </Text>
                <Chips
                  options={[
                    { key: row[4], label: row[4] },
                    { key: row[5], label: row[5] },
                  ]}
                  selected={[]}
                  onSelect={() => {}}
                />
                <View
                  style={{
                    flexDirection: "row",
                    gap: 16,
                    alignItems: "center",
                  }}
                >
                  <Pill
                    label={"Vouch " + row[2]}
                    tone="gray"
                    onPress={() => setNote("Vouch interaction is a preview.")}
                  />
                  <Text style={{ fontSize: 14, color: C.muted }}>
                    💬 18 👁 1.2K
                  </Text>
                </View>
              </View>
            ))}
            {note ? <Notice message={note} /> : null}
          </View>
        ) : (
          <View>
            <Text style={{ padding: 16, fontSize: 14, color: C.muted }}>
              12,412 MEMBERS
            </Text>
            {people.map(([name, skill, count, senior]) => (
              <View
                key={name}
                style={{
                  padding: 16,
                  borderBottomWidth: 1,
                  borderBottomColor: C.line,
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 12,
                }}
              >
                <CircleAvatar name={name} size={40} />
                <View style={{ flex: 1, gap: 4 }}>
                  <View
                    style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}
                  >
                    <Label>{name}</Label>
                    {senior ? (
                      <Text
                        style={{
                          fontSize: 12,
                          color: "#742cff",
                          backgroundColor: "#f1eaff",
                          paddingHorizontal: 6,
                          borderRadius: 4,
                        }}
                      >
                        SENIOR
                      </Text>
                    ) : null}
                  </View>
                  <Text style={{ fontSize: 14, color: "#656873" }}>
                    {skill} · Vouched by {count} peers
                  </Text>
                </View>
                <Pill
                  label={following.includes(name) ? "Following" : "Follow"}
                  tone="gray"
                  onPress={() =>
                    setFollowing(
                      following.includes(name)
                        ? following.filter((v) => v !== name)
                        : [...following, name],
                    )
                  }
                />
              </View>
            ))}
          </View>
        )}
      </ScrollView>
    </View>
  );
}
