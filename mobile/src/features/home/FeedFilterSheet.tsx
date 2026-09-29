import { Modal, Pressable } from 'react-native'
import { useTheme } from '@shopify/restyle'
import { Box, Text, Icon, type IconName } from '@hatch/ui'
import type { Theme } from '@hatch/ui'

export const FEED_FILTERS: { id: string; label: string; icon: IconName }[] = [
  { id: 'post', label: 'Post', icon: 'edit' },
  { id: 'short', label: 'Short', icon: 'video' },
  { id: 'work', label: 'Work', icon: 'tag' },
  { id: 'blog', label: 'Blog', icon: 'edit' },
  { id: 'podcast', label: 'Podcast', icon: 'mic' },
  { id: 'event', label: 'Event', icon: 'calendar' },
  { id: 'product', label: 'Product', icon: 'tag' },
]

// Post types each filter id matches — mirrors frontend/src/features/home/HomeFeedScreen.jsx's
// FILTER_POST_TYPES. GET /feed/home is cursor-only, not filterable server-side, so this
// narrows the already-loaded page client-side, same as web.
export const FILTER_POST_TYPES: Record<string, string[]> = {
  post: ['text', 'media'],
  work: ['work'],
  blog: ['article'],
  event: ['event'],
  short: ['short_video'],
  podcast: ['podcast'],
  product: ['product'],
}

function FilterChip({ label, icon, selected, onPress }: { label: string; icon?: IconName; selected: boolean; onPress: () => void }) {
  const theme = useTheme<Theme>()
  const c = selected ? theme.controlColors.accent.solid : theme.controlColors.neutral.soft
  return (
    <Pressable onPress={onPress}>
      <Box flexDirection="row" alignItems="center" gap={2} borderRadius="full" paddingHorizontal={3} paddingVertical={2} style={{ backgroundColor: c.bg }}>
        {icon ? <Icon name={icon} size="sm" tint={c.fg} /> : null}
        <Text variant="bodyStrong" style={{ color: c.fg }}>{label}</Text>
      </Box>
    </Pressable>
  )
}

/**
 * Port of the Figma "Filter Feeds" bottom sheet (Home/Home/Filter Feeds.png) —
 * frontend/src/components/FeedFilterBar.jsx's expand-in-place chip row,
 * adapted to a modal sheet since mobile has the real screen space for it.
 */
export function FeedFilterSheet({ visible, active, onSelect, onClose }: {
  visible: boolean
  active: string | null
  onSelect: (id: string | null) => void
  onClose: () => void
}) {
  const theme = useTheme<Theme>()
  return (
    <Modal transparent visible={visible} animationType="slide" onRequestClose={onClose}>
      <Pressable style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.4)' }} onPress={onClose} />
      <Box
        style={{ backgroundColor: theme.colors.bg, borderTopLeftRadius: 16, borderTopRightRadius: 16 }}
        paddingHorizontal={5}
        paddingTop={3}
        paddingBottom={8}
        gap={4}
      >
        <Box alignItems="center">
          <Box width={40} height={4} borderRadius="full" backgroundColor="border" />
        </Box>
        <Box alignItems="center">
          <FilterChip label="All" selected={!active} onPress={() => { onSelect(null); onClose() }} />
        </Box>
        <Box flexDirection="row" flexWrap="wrap" gap={2} justifyContent="center">
          {FEED_FILTERS.map((f) => (
            <FilterChip key={f.id} label={f.label} icon={f.icon} selected={active === f.id} onPress={() => { onSelect(f.id); onClose() }} />
          ))}
        </Box>
      </Box>
    </Modal>
  )
}
