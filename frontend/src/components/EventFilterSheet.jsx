import { useState } from 'react'
import { Flex, Text, Box, Button, TextField } from '@radix-ui/themes'
import { MagnifyingGlassIcon, CheckIcon } from '@radix-ui/react-icons'
import BottomSheet from './BottomSheet.jsx'
import { COMMUNITIES } from '../data/mockData.js'

// The dedicated Events "Filter" sheet from Figma, simplified to a single
// dimension (filter by community) — the small "Filter by" tabs in the
// mockup weren't legible enough to reproduce exactly, so this covers the
// one filter type that was clearly readable: a checklist of communities.
export default function EventFilterSheet({ open, onClose, selected, onApply }) {
  const [query, setQuery] = useState('')
  const [draft, setDraft] = useState(selected)

  const filtered = COMMUNITIES.filter((c) => c.name.toLowerCase().includes(query.toLowerCase()))

  const toggle = (id) => {
    setDraft((prev) => (prev.includes(id) ? prev.filter((c) => c !== id) : [...prev, id]))
  }

  return (
    <BottomSheet
      open={open}
      onClose={() => {
        setDraft(selected)
        onClose()
      }}
    >
      <Text size="5" weight="bold" style={{ display: 'block', marginBottom: 4 }}>Filter by</Text>
      <Text size="2" color="gray" style={{ display: 'block', marginBottom: 16 }}>Show events from these communities</Text>

      <Box mb="3">
        <TextField.Root size="2" placeholder="Search communities" value={query} onChange={(e) => setQuery(e.target.value)}>
          <TextField.Slot>
            <MagnifyingGlassIcon />
          </TextField.Slot>
        </TextField.Root>
      </Box>

      <Flex direction="column" gap="1" style={{ maxHeight: 320, overflowY: 'auto' }}>
        {filtered.map((c) => {
          const checked = draft.includes(c.id)
          return (
            <Flex key={c.id} align="center" justify="between" py="2" className="tap-target" onClick={() => toggle(c.id)}>
              <Flex align="center" gap="3" style={{ minWidth: 0 }}>
                <Box style={{ width: 36, height: 36, borderRadius: 'var(--radius-3)', background: c.cover, flexShrink: 0 }} />
                <Text size="2" weight="bold" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {c.name}
                </Text>
              </Flex>
              <Box
                style={{
                  width: 20,
                  height: 20,
                  borderRadius: 5,
                  border: checked ? 'none' : '1px solid var(--gray-7)',
                  background: checked ? 'var(--accent-9)' : 'transparent',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                {checked && <CheckIcon style={{ color: 'white' }} width="14" height="14" />}
              </Box>
            </Flex>
          )
        })}
      </Flex>

      <Flex gap="3" mt="4">
        {draft.length > 0 && (
          <Button size="3" variant="soft" color="gray" style={{ flex: 1 }} onClick={() => setDraft([])}>
            Clear all
          </Button>
        )}
        <Button
          size="3"
          style={{ flex: 1 }}
          onClick={() => {
            onApply(draft)
            onClose()
          }}
        >
          Apply{draft.length > 0 ? ` (${draft.length})` : ''}
        </Button>
      </Flex>
    </BottomSheet>
  )
}
