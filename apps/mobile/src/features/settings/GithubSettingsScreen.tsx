import { Alert, Linking, Text, View } from 'react-native';
import { githubErrorMessage, isGithubUrl, type GithubRepo } from '@hatch/api/github';
import { useDisconnectGithub, useGithubRepos, useGithubStatus } from '@hatch/api/github.hooks';
import { SettingsAction, SettingsHint, SettingsPage, SettingsSection } from './settingsUi';

/**
 * GitHub connection on mobile: status, the repositories shared with the Vinden
 * GitHub App, and disconnect. Connecting happens on the web app for now: the
 * GitHub App's callback returns to the web origin (native OAuth is an open
 * owner decision).
 */
export default function GithubSettingsScreen() {
  const status = useGithubStatus();
  const s = status.data;
  const repos = useGithubRepos(!!s?.connected);
  const disconnect = useDisconnectGithub();

  function confirmDisconnect() {
    Alert.alert('Disconnect GitHub?', 'Vinden will lose access to your repositories.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Disconnect', style: 'destructive', onPress: () => disconnect.mutate() },
    ]);
  }

  return <SettingsPage title="GitHub">
    <SettingsHint>Connect GitHub to submit your projects for verification. Vinden can read only the repositories you choose, and never writes to them.</SettingsHint>
    {status.isPending && <SettingsHint>Loading…</SettingsHint>}
    {status.isError && <>
      <SettingsHint error>Could not load your GitHub connection.</SettingsHint>
      <SettingsAction label="Try again" onPress={() => status.refetch()} />
    </>}
    {s && <SettingsSection title={s.connected ? `Connected as @${s.login}` : 'Not connected'}>
      {!s.configured && <SettingsHint>GitHub connection is not available yet.</SettingsHint>}
      {s.configured && !s.connected && <SettingsHint error={s.status === 'revoked'}>
        {s.status === 'revoked' ? 'Access expired or was revoked. ' : ''}Connect GitHub from the Vinden web app: Settings, GitHub.
      </SettingsHint>}
      {s.connected && <SettingsAction label={disconnect.isPending ? 'Disconnecting…' : 'Disconnect'} danger disabled={disconnect.isPending} onPress={confirmDisconnect} />}
      {disconnect.data && !disconnect.data.revokedAtGithub && <SettingsHint>Disconnected here. You can also remove Vinden under GitHub Settings, Applications.</SettingsHint>}
      {disconnect.error && <SettingsHint error>{githubErrorMessage(disconnect.error)}</SettingsHint>}
      <SettingsHint>{s.projects.used} of {s.projects.limit} free project submissions used.</SettingsHint>
    </SettingsSection>}
    {s?.connected && <SettingsSection title="Repositories">
      {repos.isPending && <SettingsHint>Loading repositories…</SettingsHint>}
      {repos.isError && <SettingsHint error>{githubErrorMessage(repos.error)}</SettingsHint>}
      {repos.data?.items.length === 0 && <SettingsHint>No repositories shared with Vinden yet.</SettingsHint>}
      {repos.data?.items.map((r: GithubRepo) => <View key={r.id} style={{ paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: '#ececf0' }}>
        <Text style={{ fontFamily: 'Graphik-Medium', fontSize: 15 }}>{r.fullName}</Text>
        <SettingsHint>{r.private ? 'Private' : 'Public'} · default branch {r.defaultBranch}</SettingsHint>
      </View>)}
      {repos.data && isGithubUrl(repos.data.installUrl) && <SettingsAction label="Choose repositories on GitHub" onPress={() => void Linking.openURL(repos.data!.installUrl)} />}
    </SettingsSection>}
  </SettingsPage>;
}
