import { useState } from "react";
import { View } from "react-native";
import { QueryBoundary } from "../../components/QueryBoundary";
import { useAccountSettings } from "../../services/settings.hooks";
import {
  SettingsBoundary,
  SettingsPage,
  SettingsSection,
  SettingsField,
  SettingsHint,
} from "./settingsUi";
function Form() {
  const { data, update } = useAccountSettings();
  const [form, setForm] = useState({
    mobile: data.mobile ?? "",
    countryCode: data.countryCode ?? "",
    displayLanguage: data.displayLanguage ?? "",
    location: data.location ?? "",
  });
  const [saved, setSaved] = useState(false);
  const set = (key: keyof typeof form, value: string) => {
    setSaved(false);
    setForm((old) => ({ ...old, [key]: value }));
  };
  const changed = Object.entries(form).some(
    ([key, value]) => value.trim() !== (data[key] ?? ""),
  );
  const invalid =
    !!form.mobile.trim() && !/^[0-9 ()-]{5,20}$/.test(form.mobile.trim())
      ? "Enter a valid phone number."
      : !!form.countryCode.trim() &&
          !/^\+?[0-9]{1,4}$/.test(form.countryCode.trim())
        ? "Enter a valid country code, such as +91."
        : "";
  const save = () => {
    if (update.isPending || !changed || invalid) return;
    update.mutate(
      Object.fromEntries(
        Object.entries(form).map(([key, value]) => [key, value.trim() || null]),
      ),
      { onSuccess: () => setSaved(true) },
    );
  };
  return (
    <SettingsPage
      title="Account"
      onSave={save}
      disabled={!changed || !!invalid}
      busy={update.isPending}
    >
      <SettingsSection title="Email Address">
        <SettingsField
          accessibilityLabel="Email address"
          value={data.email ?? ""}
          editable={false}
        />
        <SettingsHint>Your email address cannot be changed here.</SettingsHint>
      </SettingsSection>
      <SettingsSection title="Mobile No">
        <View style={{ flexDirection: "row", gap: 12 }}>
          <View style={{ width: 90 }}>
            <SettingsField
              accessibilityLabel="Country code"
              value={form.countryCode}
              onChangeText={(v) => set("countryCode", v)}
              placeholder="+91"
              maxLength={8}
              keyboardType="phone-pad"
              editable={!update.isPending}
            />
          </View>
          <View style={{ flex: 1 }}>
            <SettingsField
              accessibilityLabel="Phone number"
              value={form.mobile}
              onChangeText={(v) => set("mobile", v)}
              maxLength={20}
              keyboardType="phone-pad"
              editable={!update.isPending}
            />
          </View>
        </View>
      </SettingsSection>
      <SettingsSection title="Display Language">
        <SettingsField
          accessibilityLabel="Display language"
          value={form.displayLanguage}
          onChangeText={(v) => set("displayLanguage", v)}
          placeholder="English"
          maxLength={40}
          editable={!update.isPending}
        />
      </SettingsSection>
      <SettingsSection title="Location">
        <SettingsField
          accessibilityLabel="Location"
          value={form.location}
          onChangeText={(v) => set("location", v)}
          maxLength={255}
          editable={!update.isPending}
        />
      </SettingsSection>
      {invalid ? <SettingsHint error>{invalid}</SettingsHint> : null}
      {update.error ? (
        <SettingsHint error>
          {update.error instanceof Error
            ? update.error.message
            : "Could not save account settings. Try again."}
        </SettingsHint>
      ) : null}
      {saved ? <SettingsHint>Account updated.</SettingsHint> : null}
    </SettingsPage>
  );
}
export default function AccountSettingsScreen() {
  return (
    <SettingsBoundary title="Account">
      <Form />
    </SettingsBoundary>
  );
}
