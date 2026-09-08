import { useState } from 'react'

// Shared "tap the search icon to reveal a text field; tap again (or its X)
// to close it and clear whatever was typed" behavior. Before this hook,
// JobsScreen, CommunitiesScreen, and MessagesScreen each hand-rolled the
// same pair of `searchOpen`/`query` state plus a close handler that resets
// the query — this is that pair, extracted once.
export function useSearchToggle() {
  const [searchOpen, setSearchOpen] = useState(false)
  const [query, setQuery] = useState('')

  const openSearch = () => setSearchOpen(true)

  const closeSearch = () => {
    setSearchOpen(false)
    setQuery('')
  }

  const toggleSearch = () => {
    setSearchOpen((open) => {
      if (open) setQuery('')
      return !open
    })
  }

  return { searchOpen, query, setQuery, openSearch, closeSearch, toggleSearch }
}
