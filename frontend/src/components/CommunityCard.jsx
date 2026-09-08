import { Flex, Text, Box, Button } from '@radix-ui/themes'
import { PersonIcon, ChatBubbleIcon } from '@radix-ui/react-icons'
import { Trophy } from 'lucide-react'
import Chip from './Chip.jsx'

export default function CommunityCard({ community, joined, onToggleJoin, onOpen, featured = false }) {
  const c = community
  return (
    <Box
      style={{
        borderRadius: 'var(--radius-4)',
        border: '1px solid var(--gray-5)',
        overflow: 'hidden',
        background: 'var(--color-surface)',
        flexShrink: 0,
      }}
    >
      <Box className="tap-target" onClick={onOpen} aria-label={`Open ${c.name}`} style={{ position: 'relative', height: 120, background: c.cover }}>
        {featured && (
          <Flex
            align="center"
            justify="center"
            style={{
              position: 'absolute',
              left: 12,
              bottom: -16,
              width: 40,
              height: 40,
              borderRadius: '50%',
              background: 'white',
              boxShadow: 'var(--shadow-3)',
            }}
          >
            <Trophy size={18} color="#D97706" />
          </Flex>
        )}
      </Box>
      <Flex direction="column" gap="2" p="3" pt={featured ? '5' : '3'}>
        <Text size="3" weight="bold" className="tap-target" onClick={onOpen}>{c.name}</Text>
        <Text
          size="2"
          color="gray"
          style={{ display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}
        >
          {c.description}
        </Text>

        <Flex align="center" gap="4">
          <Flex align="center" gap="1">
            <PersonIcon width="14" height="14" style={{ color: 'var(--gray-9)' }} />
            <Text size="1" color="gray">{c.memberCountLabel}</Text>
          </Flex>
          {c.postsCountLabel != null && (
            <Flex align="center" gap="1">
              <ChatBubbleIcon width="14" height="14" style={{ color: 'var(--gray-9)' }} />
              <Text size="1" color="gray">{c.postsCountLabel}</Text>
            </Flex>
          )}
        </Flex>

        {(c.tags ?? []).length > 0 && (
          <Flex gap="2" wrap="wrap">
            {c.tags.map((t) => (
              <Chip key={t} label={t} selected={false} />
            ))}
          </Flex>
        )}

        {c.socialProof && <Text size="1" color="gray">{c.socialProof}</Text>}

        <Button
          size="2"
          mt="1"
          variant={joined ? 'soft' : 'solid'}
          color={joined ? 'gray' : c.color}
          onClick={onToggleJoin}
        >
          {joined ? 'Joined' : 'Join Community'}
        </Button>
      </Flex>
    </Box>
  )
}
