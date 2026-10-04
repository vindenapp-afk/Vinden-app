import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { useQueryClient } from "@tanstack/react-query";
import { QueryBoundary } from "../../components/QueryBoundary";
import {
  PROFILE_VISIBILITY_FIELDS,
  POSTS_VISIBILITY,
  COMMUNITY_VISIBILITY,
  CONTACT_VISIBILITY,
  DEFAULT_PRIVACY,
} from "../../services/settings";
import {
  usePrivacySettings,
  useBlockedUsers,
  settingsKeys,
} from "../../services/settings.hooks";
import { useConnectionActions } from "../../services/connections.hooks";
import { connectionName } from "../../services/connections";
import { CircleAvatar } from "../home/homeUi";
import {
  SettingsBoundary,
  SettingsPage,
  SettingsSection,
  SettingsToggle,
  SettingsHint,
  SettingsAction,
  S,
} from "./settingsUi";
function Choices({
  label,
  value,
  options,
  onChange,
  disabled,
  radio,
}: {
  label: string;
  value: string;
  options: string[];
  onChange: (value: string) => void;
  disabled: boolean;
  radio?: boolean;
}) {
  const names: Record<string, string> = {
    everyone: "Everyone",
    communities: "Communities only",
    connections: radio ? "Connections" : "Connections only",
    public: "Public",
    no_one: "No one",
  };
  return (
    <SettingsSection title={label}>
      <View
        accessibilityRole="radiogroup"
        accessibilityLabel={label}
        style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}
      >
        {options.map((option) => (
          <Pressable
            key={option}
            accessibilityRole="radio"
            aria-checked={value === option}
            aria-disabled={disabled}
            accessibilityLabel={label + ": " + names[option]}
            accessibilityState={{ checked: value === option, disabled }}
            disabled={disabled}
            onPress={() => onChange(option)}
            style={{
              minHeight: 44,
              flexDirection: "row",
              gap: 8,
              alignItems: "center",
              paddingHorizontal: radio ? 0 : 12,
              borderRadius: 24,
              borderWidth: radio ? 0 : 1,
              borderColor: value === option ? "#b7c9ff" : S.line,
              backgroundColor: radio
                ? "white"
                : value === option
                  ? "#edf2ff"
                  : "#efeff3",
            }}
          >
            {radio ? (
              <View
                style={{
                  width: 20,
                  height: 20,
                  borderRadius: 10,
                  borderWidth: value === option ? 6 : 1,
                  borderColor: value === option ? S.blue : S.line,
                }}
              />
            ) : null}
            <Text
              style={{
                fontSize: 14,
                fontFamily: "Graphik-Regular",
                color: value === option ? S.blue : S.muted,
              }}
            >
              {names[option]}
            </Text>
          </Pressable>
        ))}
      </View>
    </SettingsSection>
  );
}
function Blocked() {
  const { data } = useBlockedUsers();
  const { unblock } = useConnectionActions();
  const qc = useQueryClient();
  return (
    <View style={{ gap: 12 }}>
      {data.length ? (
        data.map((b: any) => (
          <View
            key={b.userId}
            style={{ flexDirection: "row", gap: 12, alignItems: "center" }}
          >
            <CircleAvatar
              name={connectionName(b)}
              uri={b.avatarUrl}
              size={40}
            />
            <View style={{ flex: 1 }}>
              <Text
                style={{
                  color: S.dark,
                  fontSize: 16,
                  fontFamily: "Graphik-Medium",
                }}
              >
                {connectionName(b)}
              </Text>
              {b.headline ? <SettingsHint>{b.headline}</SettingsHint> : null}
            </View>
            <SettingsAction
              label="Unblock"
              disabled={unblock.isPending}
              onPress={() =>
                unblock.mutate(b.userId, {
                  onSuccess: () =>
                    qc.invalidateQueries({ queryKey: settingsKeys.blocked }),
                })
              }
            />
          </View>
        ))
      ) : (
        <SettingsHint>You have not blocked anyone.</SettingsHint>
      )}
      {unblock.error ? (
        <SettingsHint error>{unblock.error.message}</SettingsHint>
      ) : null}
    </View>
  );
}
function Form() {
  const { data, update } = usePrivacySettings();
  const [draft, setDraft] = useState({
    showOnProfile: { ...DEFAULT_PRIVACY.showOnProfile, ...data.showOnProfile },
    postsVisibility: data.postsVisibility ?? "everyone",
    communityVisibility: data.communityVisibility ?? "everyone",
    contactVisibility: data.contactVisibility ?? "connections",
  });
  const [saved, setSaved] = useState(false);
  const changed =
    Object.entries(draft.showOnProfile).some(
      ([key, value]) =>
        value !==
        (data.showOnProfile?.[key] ??
          (DEFAULT_PRIVACY.showOnProfile as any)[key]),
    ) ||
    ["postsVisibility", "communityVisibility", "contactVisibility"].some(
      (key) =>
        (draft as any)[key] !== (data[key] ?? (DEFAULT_PRIVACY as any)[key]),
    );
  const set = (key: string, value: any) => {
    setSaved(false);
    setDraft((old) => ({ ...old, [key]: value }));
  };
  return (
    <SettingsPage
      title="Privacy & Visibility"
      onSave={() => {
        if (changed && !update.isPending)
          update.mutate(draft, { onSuccess: () => setSaved(true) });
      }}
      disabled={!changed}
      busy={update.isPending}
    >
      <SettingsSection title="Show on profile">
        {PROFILE_VISIBILITY_FIELDS.map((f) => (
          <SettingsToggle
            key={f.key}
            label={f.label}
            checked={!!(draft.showOnProfile as any)[f.key]}
            disabled={update.isPending}
            onChange={(v) =>
              set("showOnProfile", { ...draft.showOnProfile, [f.key]: v })
            }
          />
        ))}
      </SettingsSection>
      <Choices
        label="Posts visibility"
        value={draft.postsVisibility}
        options={POSTS_VISIBILITY}
        disabled={update.isPending}
        onChange={(v) => set("postsVisibility", v)}
      />
      <Choices
        label="Joined Community visibility"
        value={draft.communityVisibility}
        options={COMMUNITY_VISIBILITY}
        disabled={update.isPending}
        onChange={(v) => set("communityVisibility", v)}
      />
      <Choices
        label="Contact visibility"
        radio
        value={draft.contactVisibility}
        options={CONTACT_VISIBILITY}
        disabled={update.isPending}
        onChange={(v) => set("contactVisibility", v)}
      />
      {update.error ? (
        <SettingsHint error>
          {update.error instanceof Error
            ? update.error.message
            : "Could not save privacy preferences. Try again."}
        </SettingsHint>
      ) : null}
      {saved ? <SettingsHint>Privacy preferences updated.</SettingsHint> : null}
      <SettingsSection title="Blocked Accounts">
        <QueryBoundary>
          <Blocked />
        </QueryBoundary>
      </SettingsSection>
    </SettingsPage>
  );
}
export default function PrivacySettingsScreen() {
  return (
    <SettingsBoundary title="Privacy & Visibility">
      <Form />
    </SettingsBoundary>
  );
}
