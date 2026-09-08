import { useState } from 'react'
import { Flex, Text, Box, Button } from '@radix-ui/themes'
import { PersonIcon } from '@radix-ui/react-icons'

// A person result row — avatar, name, role, and a Follow/Following toggle.
// Used in search results and anywhere else a flat list of people shows up.
export default function PersonRow({ person, onOpen }) {
  const [following, setFollowing] = useState(false)

  return (
    <Flex align="center" justify="between" py="2">
      <Flex align="center" gap="3" className="tap-target" onClick={onOpen} style={{ minWidth: 0 }}>
        <Flex
          align="center"
          justify="center"
          style={{ width: 40, height: 40, borderRadius: '50%', background: person.avatarColor, flexShrink: 0 }}
        >
          <PersonIcon width="18" height="18" style={{ color: 'white' }} />
        </Flex>
        <Box style={{ minWidth: 0 }}>
          <Text size="2" weight="bold" style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {person.name}
          </Text>
          <Text size="1" color="gray" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {person.role}
          </Text>
        </Box>
      </Flex>
      <Button
        size="1"
        variant={following ? 'soft' : 'solid'}
        color={following ? 'gray' : undefined}
        onClick={() => setFollowing((f) => !f)}
        style={{ flexShrink: 0 }}
      >
        {following ? 'Following' : 'Follow'}
      </Button>
    </Flex>
  )
}
