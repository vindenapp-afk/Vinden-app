import { useState } from "react";
import { Redirect } from "expo-router";
import { ScrollView, View } from "react-native";
import { BottomSheet } from "../../src/components/BottomSheet";
import { CircleAvatar } from "../../src/features/home/homeUi";
import {
  C,
  Header,
  Label,
  Copy,
  Pill,
  Notice,
  WorkCover,
  WorkChips,
  Choice,
} from "../../src/features/work/workUi";
const names = ["Lena Koh", "Marcus Oduya", "Ananya Mehta"];
export default function WorkDesignPreview() {
  const [frame, setFrame] = useState("Match"),
    [message, setMessage] = useState(""),
    [vouchers, setVouchers] = useState(false);
  if (!__DEV__) return <Redirect href="/" />;
  return (
    <View style={{ flex: 1, backgroundColor: "white" }}>
      <Header title="Work design preview" />
      <View style={{ padding: 16, gap: 12 }}>
        <Notice message="Design preview · sample data" />
        <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
          {["Match", "Premium analytics", "Reputation", "Sources"].map((f) => (
            <Pill
              key={f}
              label={f}
              tone={f === frame ? "blue" : "gray"}
              onPress={() => {
                setFrame(f);
                setMessage("");
              }}
            />
          ))}
        </View>
      </View>
      <ScrollView
        contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: 40 }}
      >
        <Notice message={message} />
        {frame === "Match" ? (
          <>
            <WorkCover
              work={{
                title: "Redesigning the College Website",
                typeLabel: "UX Case Study",
                coverColor: "#bd258b",
              }}
            />
            <Label size={22}>Redesigning the College Website</Label>
            <WorkChips blue items={["Need collaborators", "UX Bangalore"]} />
            <View
              style={{
                padding: 16,
                borderRadius: 16,
                borderWidth: 1,
                borderColor: "#ffdca0",
                backgroundColor: "#fffaf1",
                gap: 12,
              }}
            >
              <Label size={18}>✨ You look like a match</Label>
              <Copy>
                Your verified UI/UX and Web Design skills match what Ananya is
                looking for.
              </Copy>
              <Pill
                label="Reach out"
                tone="gray"
                onPress={() =>
                  setMessage("Preview only · work matching has no API yet.")
                }
              />
            </View>
            <WorkChips items={["UI/UX", "Case Study", "Web Design"]} />
            <Label>Skill vouches · peer verified</Label>
            {["UI/UX", "Web Design"].map((s, n) => (
              <View
                key={s}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 12,
                  paddingVertical: 12,
                  borderBottomWidth: 1,
                  borderBottomColor: C.line,
                }}
              >
                <Label>{s}</Label>
                <View
                  style={{
                    flex: 1,
                    height: 6,
                    backgroundColor: C.gray,
                    borderRadius: 3,
                  }}
                >
                  <View
                    style={{
                      width: n ? "60%" : "85%",
                      height: 6,
                      backgroundColor: C.blue,
                      borderRadius: 3,
                    }}
                  />
                </View>
                <Copy>Vouched by {n ? 7 : 12}</Copy>
              </View>
            ))}
            <WorkChips items={["1 senior 🌟"]} />
          </>
        ) : null}
        {frame === "Premium analytics" ? (
          <>
            <Label size={20}>Creator Analytics</Label>
            <Copy muted>This week · Free plan · sample</Copy>
            <View style={{ flexDirection: "row", gap: 12 }}>
              {[
                ["Portfolio views", "1,284", "▲ 18% vs last week"],
                ["Vouches gained", "32", "▲ 9 this week"],
              ].map(([label, value, sub]) => (
                <View
                  key={label}
                  style={{
                    flex: 1,
                    padding: 16,
                    borderRadius: 16,
                    borderWidth: 1,
                    borderColor: C.line,
                    gap: 12,
                  }}
                >
                  <Copy muted>{label}</Copy>
                  <Label size={28}>{value}</Label>
                  <Copy>{sub}</Copy>
                  <View
                    style={{
                      flexDirection: "row",
                      gap: 4,
                      alignItems: "flex-end",
                      height: 32,
                    }}
                  >
                    {[12, 18, 16, 27, 20, 25, 32].map((height, n) => (
                      <View
                        key={n}
                        style={{
                          height,
                          flex: 1,
                          backgroundColor: n === 6 ? C.blue : "#eaf0ff",
                          borderRadius: 2,
                        }}
                      />
                    ))}
                  </View>
                </View>
              ))}
            </View>
            <View
              style={{
                padding: 16,
                backgroundColor: "#edf2ff",
                borderRadius: 16,
                gap: 8,
              }}
            >
              <Label>⚡ Your UI/UX skills got 12 vouches this month</Label>
              <Copy>
                1 came from a senior designer. Works tagged UI/UX are getting
                2.3× more recruiter views.
              </Copy>
            </View>
            <Label size={20}>Recruiter activity</Label>
            <View
              style={{
                padding: 16,
                borderWidth: 1,
                borderColor: C.line,
                borderRadius: 16,
                gap: 16,
              }}
            >
              <Label>3 recruiters viewed your case study this week</Label>
              {["Sara R••", "James B••"].map((name) => (
                <View
                  key={name}
                  style={{ opacity: 0.3, flexDirection: "row", gap: 12 }}
                >
                  <CircleAvatar name={name} size={40} />
                  <Label>{name}</Label>
                </View>
              ))}
              <Pill
                label="🔒 See who they are — Upgrade"
                tone="gray"
                onPress={() =>
                  setMessage(
                    "Preview only · premium recruiter identities are unavailable.",
                  )
                }
              />
            </View>
            <Label size={20}>Peer benchmark · Premium</Label>
            <View
              style={{
                padding: 16,
                borderRadius: 16,
                borderWidth: 1,
                borderColor: C.line,
                gap: 16,
              }}
            >
              {[50, 78].map((w, n) => (
                <View
                  key={n}
                  style={{
                    height: 8,
                    width: (w + "%") as any,
                    backgroundColor: "#bdd1ff",
                    opacity: 0.5,
                    borderRadius: 4,
                  }}
                />
              ))}
              <Pill
                label="🔒 Unlock benchmarks"
                tone="gray"
                onPress={() =>
                  setMessage(
                    "Preview only · benchmark and subscription APIs are unavailable.",
                  )
                }
              />
            </View>
          </>
        ) : null}
        {frame === "Reputation" ? (
          <>
            <View style={{ alignItems: "center", gap: 12 }}>
              <CircleAvatar name="Ananya Mehta" size={90} color="#996ae0" />
              <Label size={24}>Ananya Mehta</Label>
              <Copy muted>Product designer · Bangalore</Copy>
              <WorkChips items={["6 works", "39 vouches", "120 followers"]} />
            </View>
            <Label size={20}>Skill reputation</Label>
            {["UI/UX", "Web Design", "Research"].map((s, n) => (
              <Choice
                key={s}
                label={s + " · " + [24, 12, 8][n] + " vouches"}
                detail={n === 0 ? "2 seniors 🌟" : undefined}
                selected={false}
                onPress={() => setVouchers(true)}
              />
            ))}
            <Label>Demonstrated skills</Label>
            <WorkChips items={["UI/UX", "Research", "Figma"]} />
          </>
        ) : null}
        {frame === "Sources" ? (
          <>
            <Label size={18}>Where does this work live?</Label>
            {["PDF / File", "Loom Video", "Audio", "Project contributors"].map(
              (s) => (
                <Choice
                  key={s}
                  label={s}
                  detail="Reference option · preview only"
                  selected={false}
                  onPress={() =>
                    setMessage(
                      "Preview only · " +
                        s +
                        " is not connected to a supported Work contract.",
                    )
                  }
                />
              ),
            )}
          </>
        ) : null}
      </ScrollView>
      <BottomSheet visible={vouchers} onClose={() => setVouchers(false)}>
        <View style={{ padding: 20, gap: 16 }}>
          <Label size={18}>UI/UX · Skill vouchers</Label>
          <Notice message="Design preview · sample data" />
          {names.map((name, n) => (
            <View
              key={name}
              style={{ flexDirection: "row", gap: 12, alignItems: "center" }}
            >
              <CircleAvatar name={name} size={40} />
              <View style={{ flex: 1 }}>
                <Label>{name}</Label>
                <Copy muted>{n === 0 ? "Senior designer 🌟" : "Designer"}</Copy>
              </View>
              <Pill
                label="View"
                tone="gray"
                onPress={() =>
                  setMessage("Preview only · sample voucher profile.")
                }
              />
            </View>
          ))}
          <Pill label="Done" onPress={() => setVouchers(false)} />
        </View>
      </BottomSheet>
    </View>
  );
}
