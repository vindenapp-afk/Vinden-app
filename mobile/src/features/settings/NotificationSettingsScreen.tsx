import { useState } from "react";
import { QueryBoundary } from "../../components/QueryBoundary";
import { NOTIFICATION_TOGGLES } from "../../services/settings";
import { useNotificationSettings } from "../../services/settings.hooks";
import {
  SettingsBoundary,
  SettingsPage,
  SettingsSection,
  SettingsToggle,
  SettingsHint,
} from "./settingsUi";
function Form() {
  const { data, update } = useNotificationSettings();
  const [draft, setDraft] = useState<Record<string, boolean>>({
    allEnabled: data.allEnabled !== false,
    ...Object.fromEntries(
      NOTIFICATION_TOGGLES.map((t) => [t.key, !!data[t.key]]),
    ),
  });
  const [saved, setSaved] = useState(false);
  const changed = Object.entries(draft).some(
    ([key, value]) =>
      value !== (key === "allEnabled" ? data[key] !== false : !!data[key]),
  );
  const set = (key: string, value: boolean) => {
    setSaved(false);
    setDraft((old) => ({ ...old, [key]: value }));
  };
  return (
    <SettingsPage
      title="Notifications"
      onSave={() => {
        if (changed && !update.isPending)
          update.mutate(draft, { onSuccess: () => setSaved(true) });
      }}
      disabled={!changed}
      busy={update.isPending}
    >
      <SettingsSection title="General">
        <SettingsToggle
          label="All notifications"
          checked={draft.allEnabled}
          disabled={update.isPending}
          onChange={(v) => set("allEnabled", v)}
        />
        {NOTIFICATION_TOGGLES.filter((t) => t.key !== "events").map((t) => (
          <SettingsToggle
            key={t.key}
            label={t.key === "newConnections" ? "New connections" : t.label}
            checked={draft[t.key]}
            disabled={!draft.allEnabled || update.isPending}
            onChange={(v) => set(t.key, v)}
          />
        ))}
      </SettingsSection>
      <SettingsSection title="Events">
        <SettingsToggle
          label="Event reminders and updates"
          checked={draft.events}
          disabled={!draft.allEnabled || update.isPending}
          onChange={(v) => set("events", v)}
        />
      </SettingsSection>
      <SettingsHint>
        Turning notifications off preserves your individual preferences.
      </SettingsHint>
      {update.error ? (
        <SettingsHint error>
          {update.error instanceof Error
            ? update.error.message
            : "Could not save notification preferences. Try again."}
        </SettingsHint>
      ) : null}
      {saved ? (
        <SettingsHint>Notification preferences updated.</SettingsHint>
      ) : null}
    </SettingsPage>
  );
}
export default function NotificationSettingsScreen() {
  return (
    <SettingsBoundary title="Notifications">
      <Form />
    </SettingsBoundary>
  );
}
