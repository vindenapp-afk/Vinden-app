import { Flex, Text, Button, Box } from '@radix-ui/themes'
import { PersonIcon, ChatBubbleIcon } from '@radix-ui/react-icons'
import PhoneShell from '../../components/PhoneShell.jsx'
import ScreenHeader from '../../components/ScreenHeader.jsx'
import StepProgress from '../../components/StepProgress.jsx'
import Chip from '../../components/Chip.jsx'
import { COMMUNITIES } from '../../data/mockData.js'

export default function JoinCommunitiesStep({ data, setData, onBack, onNext, onSkip, total }) {
  const toggle = (id) => {
    const joined = data.communities.includes(id)
      ? data.communities.filter((c) => c !== id)
      : [...data.communities, id]
    setData({ ...data, communities: joined })
  }

  return (
    <PhoneShell>
      <ScreenHeader title="Join communities" onBack={onBack} onSkip={onSkip} />
      <StepProgress total={total} current={total} />
      <Flex direction="column" gap="4" px="5" pb="4" flexGrow="1" className="no-scrollbar" style={{ overflowY: 'auto' }}>
        {COMMUNITIES.map((c) => {
          const joined = data.communities.includes(c.id)
          const previewMembers = c.membersList?.slice(0, 3) ?? []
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
              <Box style={{ position: 'relative', height: 88 }}>
                <Box style={{ height: 88, background: `center/cover no-repeat url(${JSON.stringify(c.photo)}), ${c.cover}` }} />
                <Flex
                  align="center"
                  justify="center"
                  style={{
                    position: 'absolute',
                    left: 12,
                    bottom: -18,
                    width: 44,
                    height: 44,
                    borderRadius: '50%',
                    background: 'var(--color-surface)',
                    border: '2px solid var(--color-surface)',
                    boxShadow: 'var(--shadow-2)',
                    fontSize: 20,
                  }}
                >
                  {c.icon}
                </Flex>
              </Box>
              <Flex direction="column" gap="2" p="3" pt="4">
                <Text size="3" weight="bold">{c.name}</Text>
                <Text size="2" color="gray">{c.description}</Text>

                <Flex align="center" gap="2" wrap="wrap">
                  {c.tags.map((tag) => (
                    <Chip key={tag} label={tag} selected={false} />
                  ))}
                </Flex>

                <Flex align="center" gap="4">
                  <Flex align="center" gap="1">
                    <PersonIcon width="14" height="14" style={{ color: 'var(--gray-9)' }} />
                    <Text size="1" color="gray">{c.memberCountLabel}</Text>
                  </Flex>
                  <Flex align="center" gap="1">
                    <ChatBubbleIcon width="14" height="14" style={{ color: 'var(--gray-9)' }} />
                    <Text size="1" color="gray">{c.postsCountLabel}</Text>
                  </Flex>
                </Flex>

                {previewMembers.length > 0 && (
                  <Flex align="center" gap="2">
                    <Flex style={{ flexShrink: 0 }}>
                      {previewMembers.map((m, i) => (
                        <Box
                          key={m.id}
                          style={{
                            width: 20,
                            height: 20,
                            borderRadius: '50%',
                            background: m.avatarColor,
                            border: '2px solid var(--color-surface)',
                            marginLeft: i === 0 ? 0 : -8,
                          }}
                        />
                      ))}
                    </Flex>
                    <Text size="1" color="gray">Join {c.socialProof}</Text>
                  </Flex>
                )}

                <Button
                  size="2"
                  mt="1"
                  variant={joined ? 'soft' : 'solid'}
                  color={joined ? 'gray' : c.color}
                  onClick={() => toggle(c.id)}
                >
                  <PersonIcon /> {joined ? 'Joined' : 'Join Community'}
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
