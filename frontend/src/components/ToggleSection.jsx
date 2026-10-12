import { useState } from 'react'
import { Flex, Text, Heading, Switch } from '@radix-ui/themes'

// Shared "section with a master toggle + individually toggleable items"
// pattern — Figma repeats this exact shape for every Notifications group
// and for the Feed Algorithm block on Communities & Feed.
export default function ToggleSection({ label, items, initialOn = true }) {
  const [master, setMaster] = useState(initialOn)
  const [itemState, setItemState] = useState(() => Object.fromEntries(items.map((i) => [i.key, initialOn])))

  const toggleMaster = (v) => {
    setMaster(v)
    setItemState(Object.fromEntries(items.map((i) => [i.key, v])))
  }

  const toggleItem = (key, v) => {
    const next = { ...itemState, [key]: v }
    setItemState(next)
    setMaster(Object.values(next).every(Boolean))
  }

  return (
    <Flex direction="column" gap="2">
      <Flex align="center" justify="between">
        <Heading as="h2" size="4">{label}</Heading>
        <Switch checked={master} onCheckedChange={toggleMaster} aria-label={`Toggle all ${label}`} />
      </Flex>
      <Flex direction="column">
        {items.map((item) => (
          <Flex key={item.key} align="center" justify="between" py="2" style={{ borderBottom: '1px solid var(--gray-4)' }}>
            <Text size="2" style={{ flex: 1, marginRight: 12 }}>{item.label}</Text>
            <Switch size="1" checked={!!itemState[item.key]} onCheckedChange={(v) => toggleItem(item.key, v)} aria-label={item.label} />
          </Flex>
        ))}
      </Flex>
    </Flex>
  )
}
