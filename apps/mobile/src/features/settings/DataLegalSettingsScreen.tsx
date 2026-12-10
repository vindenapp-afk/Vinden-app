import { useState } from "react";
import { Alert, Linking, View } from "react-native";
import { BottomSheet } from "../../components/BottomSheet";
import { useAccountExport, useAccountLifecycle } from "../../services/settings.hooks";
import {
  ACCOUNT_DELETION_URL,
  PRIVACY_POLICY_URL,
  SUPPORT_EMAIL,
  TERMS_URL,
} from "../../utils/config";
import {
  SettingsPage,
  SettingsSection,
  SettingsHint,
  SettingsAction,
} from "./settingsUi";
export default function DataLegalSettingsScreen() {
  const openLink = (url: string) => {
    void Linking.openURL(url).catch(() => Alert.alert('Could not open link', 'Please try again later.'));
  };
  const { exportData, requestDeletion, cancelDeletion } = useAccountLifecycle();
  const exportStatus = useAccountExport();
  const ready = exportStatus.data?.status === "ready" ? exportStatus.data : null;
  const [exportRequested, setExportRequested] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [deleted, setDeleted] = useState(false);
  return (
    <SettingsPage title="Data & Legal" busy={requestDeletion.isPending}>
      <SettingsSection title="Privacy policy & Terms">
        <SettingsAction
          label="Privacy policy"
          disabled={!PRIVACY_POLICY_URL}
          onPress={() => openLink(PRIVACY_POLICY_URL)}
        />
        <SettingsAction
          label="Terms of service"
          disabled={!TERMS_URL}
          onPress={() => openLink(TERMS_URL)}
        />
      </SettingsSection>
      <SettingsSection title="Support">
        <SettingsAction
          label="Contact support"
          disabled={!SUPPORT_EMAIL}
          onPress={() => openLink(`mailto:${SUPPORT_EMAIL}`)}
        />
      </SettingsSection>
      <SettingsSection title="Download my data">
        {ready && (
          <SettingsAction
            label="Download your export"
            onPress={() => {
              openLink(ready.url);
              setTimeout(() => void exportStatus.refetch(), 1000);
            }}
          />
        )}
        <SettingsAction
          label={
            exportData.isPending
              ? "Requesting..."
              : exportRequested
                ? "Export requested"
                : "Request Export"
          }
          disabled={exportData.isPending || exportRequested}
          onPress={() =>
            exportData.mutate(undefined, {
              onSuccess: () => setExportRequested(true),
            })
          }
        />
        <SettingsHint>
          {exportRequested
            ? "You will receive a notification when your export is ready."
            : ready
              ? `Your export is ready until ${new Date(ready.expiresAt).toLocaleString()}.`
              : "Request a copy of your Vinden account data."}
        </SettingsHint>
      </SettingsSection>
      <SettingsSection title="Delete account">
        <SettingsAction
          label="Account deletion information"
          disabled={!ACCOUNT_DELETION_URL}
          onPress={() => openLink(ACCOUNT_DELETION_URL)}
        />
        {deleted ? (
          <>
            <SettingsHint>
              Your account is scheduled for deletion after a 30-day grace
              period.
            </SettingsHint>
            <SettingsAction
              label={
                cancelDeletion.isPending
                  ? "Cancelling..."
                  : "Cancel deletion request"
              }
              disabled={cancelDeletion.isPending}
              onPress={() =>
                cancelDeletion.mutate(undefined, {
                  onSuccess: () => setDeleted(false),
                })
              }
            />
          </>
        ) : (
          <>
            <SettingsAction
              label="Request Deletion"
              danger
              onPress={() => setConfirm(true)}
            />
            <SettingsHint>
              This removes your profile, work and applications after a 30-day
              grace period.
            </SettingsHint>
          </>
        )}
      </SettingsSection>
      {exportData.error || requestDeletion.error || cancelDeletion.error ? (
        <SettingsHint error>
          {
            (exportData.error || requestDeletion.error || cancelDeletion.error)
              ?.message
          }
        </SettingsHint>
      ) : null}
      <BottomSheet
        visible={confirm}
        onClose={() => {
          if (!requestDeletion.isPending) setConfirm(false);
        }}
      >
        <View style={{ padding: 20, gap: 16 }}>
          <SettingsSection title="Delete your account?">
            <SettingsHint>
              Your account will be scheduled for permanent deletion in 30 days.
            </SettingsHint>
            <SettingsAction
              label={
                requestDeletion.isPending ? "Requesting..." : "Confirm deletion"
              }
              danger
              disabled={requestDeletion.isPending}
              onPress={() => {
                if (!requestDeletion.isPending)
                  requestDeletion.mutate(undefined, {
                    onSuccess: () => {
                      setDeleted(true);
                      setConfirm(false);
                    },
                  });
              }}
            />
            <SettingsAction
              label="Cancel"
              disabled={requestDeletion.isPending}
              onPress={() => setConfirm(false)}
            />
            {requestDeletion.error ? (
              <SettingsHint error>{requestDeletion.error.message}</SettingsHint>
            ) : null}
          </SettingsSection>
        </View>
      </BottomSheet>
    </SettingsPage>
  );
}
