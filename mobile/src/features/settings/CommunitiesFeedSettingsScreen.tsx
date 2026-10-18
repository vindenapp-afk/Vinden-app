import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useInterestsSettings } from '@hatch/api/settings.hooks';
import { SettingsAction, SettingsBoundary, SettingsHint, SettingsPage, SettingsSection, S } from './settingsUi';
const journeys = ['Founder', 'Aspiring Founder', 'Operator', 'Student', 'Investor', 'Other'];
const topics = ['Startups', 'Product Design', 'Web Development', 'Freelancing', 'Content Creation', 'AI/ML', 'UI/UX', 'Marketing', 'Career Growth', 'Networking', 'Community Building', 'Storytelling', 'Personal Branding', 'Investing', 'No-code Tools', 'Pitching & Funding'];
function Content() {
  const settings = useInterestsSettings();
  const [journey, setJourney] = useState(settings.data.journeyPoint || '');
  const [interests, setInterests] = useState<string[]>(settings.data.topics || []);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState(false);
  async function save() {
    if (busy) return;
    setBusy(true); setMessage(''); setError(false);
    try { await settings.setTopics.mutateAsync(interests); if (journey) await settings.setJourney.mutateAsync(journey); setMessage('Preferences saved.'); }
    catch (e) { setError(true); setMessage(e instanceof Error ? e.message : 'Could not save your preferences.'); }
    finally { setBusy(false); }
  }
  function choices(items: string[], selected: (value: string) => boolean, change: (value: string) => void) {
    return <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{items.map(item => <Pressable key={item} accessibilityRole="button" accessibilityState={{ selected: selected(item), disabled: busy }} disabled={busy} onPress={() => { setMessage(''); change(item); }} style={{ paddingHorizontal: 14, paddingVertical: 12, borderRadius: 24, borderWidth: 1, borderColor: selected(item) ? S.blue : S.line, backgroundColor: selected(item) ? '#edf4ff' : 'white' }}><Text style={{ color: selected(item) ? S.blue : S.dark }}>{item}</Text></Pressable>)}</View>;
  }
  return <SettingsPage title="Communities & Feed" busy={busy}><SettingsSection title="Your Journey Point">{choices(journeys, item => journey === item, setJourney)}</SettingsSection><SettingsSection title="Interests">{choices([...new Set([...topics, ...interests])], item => interests.includes(item), item => setInterests(old => old.includes(item) ? old.filter(value => value !== item) : [...old, item]))}</SettingsSection>{!!message && <SettingsHint error={error}>{message}</SettingsHint>}<SettingsAction label={busy ? 'Saving…' : 'Save Changes'} disabled={busy} onPress={save} /></SettingsPage>;
}
export default function CommunitiesFeedSettingsScreen() { return <SettingsBoundary title="Communities & Feed"><Content /></SettingsBoundary>; }
