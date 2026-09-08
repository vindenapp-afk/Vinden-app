import { useState } from 'react'
import { Flex, Text } from '@radix-ui/themes'
import { ChevronDownIcon, ChevronUpIcon } from '@radix-ui/react-icons'
import Chip from './Chip.jsx'
import { FEED_FILTERS } from '../data/feedData.js'

export default function FeedFilterBar({ active, setActive }) {
  const [open, setOpen] = useState(false)

  return (
    <Flex direction="column" gap="3" mb="1">
      <Flex
        align="center"
        gap="1"
        className="tap-target"
        onClick={() => setOpen((o) => !o)}
        style={{ alignSelf: 'flex-start' }}
      >
        <Text size="2" weight="medium">
          {active ? FEED_FILTERS.find((f) => f.id === active)?.label : 'All'}
        </Text>
        {open ? <ChevronUpIcon /> : <ChevronDownIcon />}
      </Flex>

      {open && (
        <Flex gap="2" wrap="wrap">
          <Chip label="All" selected={!active} onClick={() => setActive(null)} />
          {FEED_FILTERS.map((f) => (
            <Chip key={f.id} label={f.label} selected={active === f.id} onClick={() => setActive(f.id)} />
          ))}
        </Flex>
      )}
    </Flex>
  )
}
