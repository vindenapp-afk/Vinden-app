import { useState } from 'react'
import { Image, Pressable } from 'react-native'
import { router } from 'expo-router'
import { useTheme } from '@shopify/restyle'
import { Box, Text, IconButton, Avatar, Icon } from '@hatch/ui'
import type { Theme } from '@hatch/ui'
import type { FeedCard } from '../../services/feed'

// REACTION_KEYS order from packages/api/src/engagement.ts, mapped to the emoji
// + colors in the Figma reaction picker (Home/Reaction/Tap on reaction icon.png).
const REACTIONS: { key: string; emoji: string; color: string }[] = [
  { key: 'like', emoji: '👍', color: '#2977ff' },
  { key: 'celebrate', emoji: '📣', color: '#f97316' },
  { key: 'support', emoji: '🤝', color: '#22c55e' },
  { key: 'love', emoji: '❤️', color: '#ef4444' },
  { key: 'insightful', emoji: '💡', color: '#eab308' },
  { key: 'funny', emoji: '😄', color: '#38bdf8' },
]

function ReactionPicker({ onSelect }: { onSelect: (key: string) => void }) {
  const theme = useTheme<Theme>()
  return (
    <Box
      flexDirection="row"
      gap={2}
      borderRadius="full"
      padding={2}
      style={{ backgroundColor: theme.colors.bg, ...theme.shadows.md, position: 'absolute', bottom: '100%', left: 0, marginBottom: 8 }}
    >
      {REACTIONS.map((r) => (
        <Pressable key={r.key} onPress={() => onSelect(r.key)} hitSlop={4}>
          <Box width={36} height={36} borderRadius="full" alignItems="center" justifyContent="center" style={{ backgroundColor: `${r.color}22` }}>
            <Text style={{ fontSize: 18 }}>{r.emoji}</Text>
          </Box>
        </Pressable>
      ))}
    </Box>
  )
}

function ReactionButton({ reaction, likes, onReact }: { reaction: string | null; likes: number; onReact: (key: string | null) => void }) {
  const [pickerOpen, setPickerOpen] = useState(false)
  const active = REACTIONS.find((r) => r.key === reaction)

  return (
    <Box style={{ position: 'relative' }}>
      {pickerOpen ? (
        <ReactionPicker
          onSelect={(key) => {
            onReact(key)
            setPickerOpen(false)
          }}
        />
      ) : null}
      <Pressable
        onPress={() => onReact(reaction ? null : 'like')}
        onLongPress={() => setPickerOpen(true)}
        delayLongPress={250}
      >
        <Box flexDirection="row" alignItems="center" gap={2}>
          {active ? <Text style={{ fontSize: 16 }}>{active.emoji}</Text> : <Icon name="heart" size="md" color="textMuted" />}
          <Text variant="body" color={active ? 'text' : 'textMuted'}>{likes}</Text>
        </Box>
      </Pressable>
    </Box>
  )
}

/**
 * Port of the Figma Home feed's post card (Home/Home/Home.png +
 * Home/Reaction, Home/Connection, Home/Post Options frames) — plain
 * full-bleed rows with a divider, not the boxed/shadowed @hatch/ui
 * PostCard (that shared atom stays as-is for Community/Profile, which
 * haven't been audited against their own Figma frames yet).
 */
export function FeedPostCard({ card, currentUserId, onReact, onComment, onRepost, onConnect, onMore }: {
  card: FeedCard
  currentUserId?: string
  onReact: (reactionType: string | null) => void
  onComment: () => void
  onRepost: () => void
  onConnect: () => void
  onMore: () => void
}) {
  const [expanded, setExpanded] = useState(false)
  const isOwnPost = !!currentUserId && card.authorId === currentUserId
  const canConnect = !isOwnPost && card.authorId && card.connectionState === 'none'

  return (
    <Box borderBottomWidth={1} style={{ borderColor: 'rgba(0,0,0,0.06)' }} paddingVertical={4}>
      <Box flexDirection="row" alignItems="flex-start" gap={3} paddingHorizontal={5}>
        <Pressable
          disabled={!card.authorUsername}
          onPress={() => card.authorUsername && router.push(`/profile/${card.authorUsername}` as any)}
        >
          <Avatar uri={card.avatarUrl ?? undefined} name={card.name} size="md" />
        </Pressable>
        <Box flex={1} style={{ minWidth: 0 }}>
          <Text variant="bodyStrong" numberOfLines={1}>{card.name}</Text>
          {card.role ? <Text variant="caption" color="textMuted" numberOfLines={1}>{card.role}</Text> : null}
          <Text variant="caption" color="textSubtle">{card.time}</Text>
        </Box>
        {canConnect ? (
          <Pressable onPress={onConnect} hitSlop={8}>
            <Box width={32} height={32} borderRadius="full" alignItems="center" justifyContent="center" backgroundColor="accentSubtle">
              <Icon name="plus" size="sm" color="accentText" />
            </Box>
          </Pressable>
        ) : null}
        <IconButton name="more" accessibilityLabel="More options" variant="ghost" color="neutral" onPress={onMore} />
      </Box>

      <Box paddingHorizontal={5} marginTop={2}>
        <Text variant="body" numberOfLines={expanded ? undefined : 3}>{card.text}</Text>
        {!expanded && card.text.length > 140 ? (
          <Pressable onPress={() => setExpanded(true)}>
            <Text variant="bodyStrong" color="accentText">Read more</Text>
          </Pressable>
        ) : null}
      </Box>

      {card.image ? (
        <Image source={{ uri: card.image }} style={{ width: '100%', aspectRatio: 1.4, marginTop: 12 }} resizeMode="cover" />
      ) : null}

      <Box flexDirection="row" alignItems="center" justifyContent="space-between" paddingHorizontal={5} marginTop={3}>
        <Box flexDirection="row" alignItems="center" gap={6}>
          <ReactionButton reaction={card.reaction} likes={card.likes} onReact={onReact} />
          <IconButton name="comment" accessibilityLabel={`Comment, ${card.comments} comments`} variant="ghost" color="neutral" count={card.comments} onPress={onComment} />
        </Box>
        <Pressable onPress={onRepost}>
          <Box flexDirection="row" alignItems="center" gap={2}>
            <Text variant="body" color={card.isReposted ? 'accentText' : 'textMuted'}>{card.reposts}</Text>
            <Icon name="share" size="md" color={card.isReposted ? 'accent' : 'textMuted'} />
          </Box>
        </Pressable>
      </Box>
    </Box>
  )
}

export default FeedPostCard
