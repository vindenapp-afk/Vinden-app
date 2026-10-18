import { Alert, Linking, Pressable } from 'react-native'
import { Text } from '@hatch/ui'
import { HOME } from './homeUi'
import type { FeedCard } from '../../services/feed'
export function PublicationLink({ publication }: { publication: FeedCard['publication'] }) {
  if (!publication) return null
  try { const url = new URL(publication.url); if (url.protocol !== 'https:' || url.username || url.password) return null } catch { return null }
  const label = publication.kind === 'podcast' ? 'Listen to episode' : 'Visit product'
  return <Pressable accessibilityRole="link" accessibilityLabel={label} onPress={() => { void Linking.openURL(publication.url).catch(() => Alert.alert('Could not open link', 'Please try again.')) }} style={{ alignSelf: 'flex-start', paddingHorizontal: 16, paddingVertical: 10, borderRadius: 24, backgroundColor: HOME.chipBlueBg, marginVertical: 10 }}><Text style={{ color: HOME.blueText }}>{label} ↗</Text></Pressable>
}
