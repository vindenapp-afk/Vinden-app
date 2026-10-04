import { useState } from 'react'
import { ActivityIndicator, Pressable, ScrollView, TextInput, useWindowDimensions, View } from 'react-native'
import { Text } from '@hatch/ui'
import { BottomSheet } from '../../components/BottomSheet'
import { FIcon } from '../../components/FIcon'
import { useJoinedCommunitiesList } from '../../services/communities.hooks'
import { CheckGlyph } from '../onboarding/onbUi'
import { CircleAvatar, HOME } from './homeUi'

type JoinedCommunity = { id: string; name: string; description: string; profileUrl?: string | null }

export type PostAudience = { visibility: 'everyone' | 'connections'; communityId?: string; communityName?: string }

function Toggle({ checked, label, onChange }: { checked: boolean; label: string; onChange: () => void }) {
  return <Pressable accessibilityRole="switch" accessibilityLabel={label} accessibilityState={{ checked }} aria-checked={checked} onPress={onChange} style={{ width: 42, height: 24, borderRadius: 12, borderWidth: 1, borderColor: checked ? HOME.blueText : '#b9bbc6', backgroundColor: checked ? HOME.blue : '#eeeff2', justifyContent: 'center', paddingHorizontal: 1 }}>
    <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: '#ffffff', alignSelf: checked ? 'flex-end' : 'flex-start', borderWidth: 0.5, borderColor: '#c4c6cd' }} />
  </Pressable>
}

/** One community per post: the existing POST /posts contract accepts communityId. */
export function PostAudienceSheet({ visible, audience, onChange, onClose }: { visible: boolean; audience: PostAudience; onChange: (audience: PostAudience) => void; onClose: () => void }) {
  const compact = useWindowDimensions().width < 360
  const audienceIcon = compact ? 24 : 32
  const communities = useJoinedCommunitiesList()
  const [showCommunities, setShowCommunities] = useState(!!audience.communityId)
  const [search, setSearch] = useState('')
  const joined: JoinedCommunity[] = communities.data ?? []
  const rows = joined.filter(c => c.name.toLowerCase().includes(search.trim().toLowerCase()))
  const connectionsOnly = audience.visibility === 'connections'
  return <BottomSheet visible={visible} onClose={onClose}>
    <View style={{ marginTop: 28, flexShrink: 1 }}>
      <Text style={{ marginHorizontal: HOME.side, fontSize: 18, lineHeight: 24, fontFamily: 'Graphik-Medium', color: HOME.dark }}>Choose Where to Post</Text>
      <View style={{ marginTop: 20, marginBottom: 16, marginHorizontal: HOME.side, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: compact ? 4 : 8 }}>
          <View style={{ width: audienceIcon, height: audienceIcon, borderRadius: audienceIcon / 2, backgroundColor: HOME.chipBlueBg, alignItems: 'center', justifyContent: 'center' }}><FIcon name="audience" size={20} color={HOME.blueText} /></View>
          <Text style={{ fontSize: compact ? 14 : 16, fontFamily: 'Graphik-Medium', color: HOME.dark }}>Everyone</Text>
        </View>
        <Toggle label="Connections only" checked={connectionsOnly} onChange={() => onChange({ ...audience, visibility: connectionsOnly ? 'everyone' : 'connections' })} />
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: compact ? 4 : 8 }}>
          <Text style={{ fontSize: compact ? 14 : 16, fontFamily: 'Graphik-Medium', color: HOME.dark }}>Connections</Text>
          <View style={{ width: audienceIcon, height: audienceIcon, borderRadius: audienceIcon / 2, backgroundColor: HOME.chipBlueBg, alignItems: 'center', justifyContent: 'center' }}><FIcon name="connections" size={20} color={HOME.blueText} /></View>
        </View>
      </View>
      <View style={{ borderTopWidth: 1, borderTopColor: HOME.line, paddingTop: 16, paddingHorizontal: HOME.side, flexDirection: 'row', alignItems: 'center', gap: 24 }}>
        <Text style={{ fontSize: 18, lineHeight: 24, fontFamily: 'Graphik-Medium', color: HOME.dark }}>Post to Communities</Text>
        <Toggle label="Post to communities" checked={showCommunities} onChange={() => {
          setShowCommunities(!showCommunities)
          if (showCommunities) onChange({ visibility: audience.visibility })
        }} />
      </View>
      {showCommunities ? <View style={{ flexShrink: 1, paddingHorizontal: HOME.side, marginTop: 14 }}>
        <View style={{ height: 40, borderRadius: 20, borderWidth: 1, borderColor: '#d8d9e0', flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, gap: 8 }}>
          <FIcon name="search" size={18} color={HOME.muted} />
          <TextInput accessibilityLabel="Search communities" placeholder="Search communities" placeholderTextColor={HOME.muted} value={search} onChangeText={setSearch} style={{ flex: 1, fontSize: 14, fontFamily: 'Graphik-Regular', color: HOME.dark, padding: 0 }} />
        </View>
        <ScrollView style={{ marginTop: 16, maxHeight: 320 }} keyboardShouldPersistTaps="handled">
          {communities.isPending ? <ActivityIndicator accessibilityLabel="Loading communities" color={HOME.blue} /> : communities.isError ? <Pressable onPress={() => communities.refetch()} accessibilityRole="button"><Text style={{ color: '#ce2c31', fontSize: 14 }}>Could not load communities. Tap to retry.</Text></Pressable> : !rows.length ? <Text style={{ color: HOME.muted, fontSize: 14 }}>{search ? 'No matching communities.' : 'Join a community to post there.'}</Text> : rows.map(c => {
            const selected = audience.communityId === c.id
            return <Pressable key={c.id} accessibilityRole="radio" accessibilityLabel={c.name} accessibilityState={{ checked: selected }} aria-checked={selected} onPress={() => onChange(selected ? { visibility: audience.visibility } : { ...audience, communityId: c.id, communityName: c.name })} style={{ minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <CircleAvatar uri={c.profileUrl} name={c.name} size={40} color={HOME.chipBlueBg} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text numberOfLines={1} style={{ fontSize: 16, lineHeight: 22, fontFamily: 'Graphik-Medium', color: HOME.dark }}>{c.name}</Text>
                <Text numberOfLines={1} style={{ fontSize: 14, lineHeight: 20, color: HOME.dark }}>{c.description}</Text>
              </View>
              <View style={{ width: 20, height: 20, borderRadius: 4, borderWidth: 1, borderColor: selected ? HOME.blue : '#c4c6cd', backgroundColor: selected ? HOME.blue : '#ffffff', alignItems: 'center', justifyContent: 'center' }}>{selected ? <CheckGlyph size={17} color="#ffffff" /> : null}</View>
            </Pressable>
          })}
        </ScrollView>
      </View> : null}
    </View>
  </BottomSheet>
}
