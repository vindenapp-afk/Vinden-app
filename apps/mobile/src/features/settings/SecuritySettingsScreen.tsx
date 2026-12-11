import { View, Text } from 'react-native';
import { useSessions, useRevokeSession } from '@hatch/api/identity.hooks';
import { SettingsAction, SettingsBoundary, SettingsHint, SettingsPage, SettingsSection } from './settingsUi';

function Sessions() {
  const { data: sessions } = useSessions();
  const revoke = useRevokeSession();
  return <SettingsPage title="Security & Access">
    <SettingsSection title="Active Sessions">
      {sessions.length === 0 && <SettingsHint>No active sessions.</SettingsHint>}
      {sessions.map((session: { id: string; status: string; createdAt: number; expireAt: number; isCurrent?: boolean }) => <View key={session.id} style={{ paddingVertical: 12, gap: 8, borderBottomWidth: 1, borderBottomColor: '#ececf0' }}>
        <Text style={{ fontFamily: 'Graphik-Medium', fontSize: 16 }}>{session.isCurrent ? 'This device' : 'Other device'}</Text>
        <SettingsHint>Signed in {new Date(session.createdAt).toLocaleString()}{session.expireAt ? ` · Expires ${new Date(session.expireAt).toLocaleString()}` : ''}</SettingsHint>
        <SettingsAction label="Revoke session" disabled={revoke.isPending} onPress={() => revoke.mutate(session.id)} />
      </View>)}
      {revoke.error && <SettingsHint error>{revoke.error.message}</SettingsHint>}
    </SettingsSection>
  </SettingsPage>;
}

export default function SecuritySettingsScreen() {
  return <SettingsBoundary title="Security & Access"><Sessions /></SettingsBoundary>;
}
