import { Flex, Text, Button, Box } from '@radix-ui/themes'
import { PersonIcon, ChatBubbleIcon } from '@radix-ui/react-icons'
import PhoneShell from '../../components/PhoneShell.jsx'
import ScreenHeader from '../../components/ScreenHeader.jsx'
import { COMMUNITIES } from '../../data/mockData.js'

export default function JoinCommunitiesStep({ data, setData, onBack, onNext, onSkip }) {
  const toggle = (id) => {
    const joined = data.communities.includes(id)
      ? data.communities.filter((c) => c !== id)
      : [...data.communities, id]
    setData({ ...data, communities: joined })
  }

  return (
    <PhoneShell>
      <ScreenHeader title="Join communities" onBack={onBack} onSkip={onSkip} />
      <Flex direction="column" gap="4" px="5" pb="4" flexGrow="1" className="no-scrollbar" style={{ overflowY: 'auto' }}>
        {COMMUNITIES.map((c) => {
          const joined = data.communities.includes(c.id)
          return (
            <Box
              key={c.id}
              style={{
                borderRadius: 'var(--radius-4)',
                border: '1px solid var(--gray-5)',
                overflow: 'hidden',
                background: 'var(--color-surface)',
                flexShrink: 0,
              }}
            >
              <Box style={{ height: 88, background: c.cover }} />
              <Flex direction="column" gap="2" p="3">
                <Text size="3" weight="bold">{c.name}</Text>
                <Text size="2" color="gray">{c.description}</Text>
                <Flex align="center" gap="4">
                  <Flex align="center" gap="1">
                    <PersonIcon width="14" height="14" style={{ color: 'var(--gray-9)' }} />
                    <Text size="1" color="gray">{c.members}</Text>
                  </Flex>
                  <Flex align="center" gap="1">
                    <ChatBubbleIcon width="14" height="14" style={{ color: 'var(--gray-9)' }} />
                    <Text size="1" color="gray">{c.posts} posts/wk</Text>
                  </Flex>
                </Flex>
                <Button
                  size="2"
                  mt="1"
                  variant={joined ? 'soft' : 'solid'}
                  color={joined ? 'gray' : c.color}
                  onClick={() => toggle(c.id)}
                >
                  {joined ? 'Joined' : 'Join Community'}
                </Button>
              </Flex>
            </Box>
          )
        })}
      </Flex>
      <Flex px="5" pb="5" pt="3">
        <Button size="3" style={{ width: '100%' }} onClick={onNext}>
          Continue
        </Button>
      </Flex>
    </PhoneShell>
  )
}
