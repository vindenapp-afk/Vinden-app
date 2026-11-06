// Query-key root for every list of feed cards (profile and community feeds).
// Mutations that change a card (save, delete, mute, block) invalidate
// `feedKeys.all`. There is no home feed; the works feed lives in works.hooks.
export const feedKeys = {
  all: ['feed'],
}
