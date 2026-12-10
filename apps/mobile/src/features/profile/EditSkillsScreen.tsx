import { useState } from "react";
import { ScrollView, View } from "react-native";
import { router } from "expo-router";
import { BottomSheet } from "../../components/BottomSheet";
import { QueryBoundary } from "../../components/QueryBoundary";
import { useAuth } from "../../state/AuthProvider";
import { useProfile, useProfileMutations } from "../../services/profile.hooks";
import { SKILL_OPTIONS } from "../../data/settingsData";
import {
  C,
  Header,
  Label,
  Notice,
  Pill,
  Copy,
  FormField,
  ProfileCover,
  ProfileChips,
  SearchField,
} from "./profileUi";
function Skills({ username }: { username: string }) {
  const { data } = useProfile(username),
    m = useProfileMutations(username),
    [search, setSearch] = useState(""),
    [custom, setCustom] = useState(""),
    [error, setError] = useState("");
  const selected = (data.user.skills ?? [])
      .map((s: any) => (typeof s === "string" ? s : s.skill))
      .filter(Boolean),
    busy = m.addSkill.isPending || m.deleteSkill.isPending,
    options = Array.from(
      new Set<string>([...selected, ...SKILL_OPTIONS]),
    ).filter((s) => s.toLowerCase().includes(search.trim().toLowerCase()));
  function back() {
    if (!busy)
      router.canGoBack() ? router.back() : router.replace("/profile/edit");
  }
  function toggle(skill: string) {
    if (busy) return;
    setError("");
    (selected.includes(skill) ? m.deleteSkill : m.addSkill).mutate(skill, {
      onError: (e: any) =>
        setError(e.message || "Could not update that skill."),
    });
  }
  function add() {
    const value = custom.trim();
    if (!value || busy) return;
    if (selected.some((s: string) => s.toLowerCase() === value.toLowerCase())) {
      setError("That skill is already on your profile.");
      return;
    }
    setError("");
    m.addSkill.mutate(value, {
      onSuccess: () => setCustom(""),
      onError: (e: any) =>
        setError(e.message || "Could not add your skill. Your entry is kept."),
    });
  }
  return (
    <View style={{ flex: 1, backgroundColor: "white" }}>
      <Header title="Edit Profile" fallback="/profile/edit" />
      <ProfileCover user={data.user} />
      <BottomSheet visible onClose={back}>
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ padding: 16, gap: 24, paddingBottom: 24 }}
        >
          <Label size={20}>Skills</Label>
          <SearchField
            label="Search Skills"
            value={search}
            onChangeText={setSearch}
          />
          <Copy muted>Changes save as you select or remove skills.</Copy>
          <ProfileChips
            items={options}
            selected={selected}
            disabled={busy}
            onSelect={toggle}
          />
          {!options.length ? (
            <Copy muted>No matching skills. Add your own below.</Copy>
          ) : null}
          <FormField
            label="Add a skill"
            value={custom}
            onChange={setCustom}
            maxLength={50}
            editable={!busy}
            placeholder="Your skill"
          />
          <Pill
            label={m.addSkill.isPending ? "Adding…" : "Add skill"}
            tone="soft"
            disabled={!custom.trim() || busy}
            onPress={add}
          />
          <Notice message={error} error />
          <Pill label="Done" disabled={busy} onPress={back} />
        </ScrollView>
      </BottomSheet>
    </View>
  );
}
export default function EditSkillsScreen() {
  const { user } = useAuth();
  return user?.username ? (
    <QueryBoundary>
      <Skills username={user.username} />
    </QueryBoundary>
  ) : (
    <View style={{ padding: 24 }}>
      <Copy muted>Finish onboarding to edit your profile.</Copy>
    </View>
  );
}
