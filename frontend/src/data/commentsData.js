// Reaction options for posts and comments (key, emoji, label).

export const REACTIONS = [
  { key: 'like', emoji: '👍', label: 'Like' },
  { key: 'happy', emoji: '😊', label: 'Happy' },
  { key: 'excited', emoji: '🤩', label: 'Excited' },
  { key: 'funny', emoji: '😂', label: 'Funny' },
  { key: 'sad', emoji: '😢', label: 'Sad' },
  { key: 'shocked', emoji: '😲', label: 'Shocked' },
  { key: 'neutral', emoji: '😐', label: 'Neutral' },
]

export function reactionFor(key) {
  return REACTIONS.find((r) => r.key === key) || REACTIONS[0]
}

