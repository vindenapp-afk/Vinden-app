import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Flex, Text, Heading, Button, Box, Badge, VisuallyHidden } from '@radix-ui/themes'
import { CheckCircledIcon, ChatBubbleIcon, EyeOpenIcon, ClockIcon } from '@radix-ui/react-icons'
import { Handshake } from 'lucide-react'
import PhoneShell from '../../components/PhoneShell.jsx'
import BottomNav from '../../components/BottomNav.jsx'
import Chip from '../../components/Chip.jsx'
import QueryBoundary from '../../components/QueryBoundary.jsx'
import { useWorkFeed } from '../../services/works.hooks.js'
import { WORK_SCOPES, WORK_SORTS, formatWorkCount } from '../../services/works.js'

export function WorkCard({ work, onOpen }) {
  return (
    <Box style={{ border: '1px solid var(--gray-5)', borderRadius: 'var(--radius-4)', padding: 16, background: 'var(--color-surface)' }}>
      <Flex align="center" gap="2" style={{ minWidth: 0 }}>
        <Box style={{ width: 36, height: 36, borderRadius: '50%', background: work.cover, flexShrink: 0, overflow: 'hidden' }}>
          {work.authorAvatarUrl && <img src={work.authorAvatarUrl} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />}
        </Box>
        <Box style={{ minWidth: 0 }}>
          <Text size="2" weight="bold" style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {work.authorName}
          </Text>
          <Text size="1" color="gray">{work.authorRole || work.typeLabel} · {work.dateLabel}</Text>
        </Box>
      </Flex>

      <Text size="4" weight="bold" mt="3" className="tap-target" onClick={onOpen} style={{ display: 'block' }}>
        {work.title}
      </Text>

      <Flex align="center" gap="1" mt="2">
        {work.awaitingVerification ? (
          <Badge color="amber" variant="soft" radius="full"><ClockIcon /> Awaiting verification</Badge>
        ) : work.workVerified ? (
          <Badge color="green" variant="soft" radius="full">
            <CheckCircledIcon /> Verified{work.workScore != null ? ` · score ${work.workScore}` : ''}
          </Badge>
        ) : null}
      </Flex>

      {work.summary && (
        <Text size="2" color="gray" mt="2" style={{ display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
          {work.summary}
        </Text>
      )}

      <Box mt="3" onClick={onOpen} className="tap-target" aria-label={`Open ${work.title}`} style={{ height: 150, borderRadius: 'var(--radius-3)', background: work.cover, overflow: 'hidden' }}>
        {work.coverUrl && <img src={work.coverUrl} alt={work.title} loading="lazy" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />}
      </Box>

      {(work.skills.length > 0 || work.intents.some((i) => i.active)) && (
        <Flex align="center" gap="2" mt="3" wrap="wrap">
          {work.intents.filter((i) => i.active).map((i) => (
            <Badge key={i.label} color="blue" variant="soft" radius="full">💼 {i.label}</Badge>
          ))}
          {work.skills.map((s) => <Chip key={s} label={s} selected={work.myVouchedSkills.includes(s)} />)}
        </Flex>
      )}

      <Flex align="center" gap="4" mt="3">
        <Flex align="center" gap="1"><Handshake size={16} color="var(--gray-10)" /><Text size="2" color="gray">{formatWorkCount(work.vouchCount)}</Text></Flex>
        <Flex align="center" gap="1"><ChatBubbleIcon width="16" height="16" style={{ color: 'var(--gray-10)' }} /><Text size="2" color="gray">{formatWorkCount(work.commentCount)}</Text></Flex>
        <Flex align="center" gap="1"><EyeOpenIcon width="16" height="16" style={{ color: 'var(--gray-10)' }} /><Text size="2" color="gray">{formatWorkCount(work.viewCount)}</Text></Flex>
      </Flex>
    </Box>
  )
}

function WorkFeed({ scope, sort }) {
  const navigate = useNavigate()
  const { data, hasNextPage, fetchNextPage, isFetchingNextPage } = useWorkFeed({ scope, sort })

  if (data.isEmpty || data.works.length === 0) {
    return (
      <Flex direction="column" align="center" justify="center" gap="3" py="9" px="5">
        <Heading as="h2" size="4" align="center">
          {scope === 'following' ? "You're not following anyone yet" : scope === 'communities' ? 'No community work yet' : 'No work to show'}
        </Heading>
        <Text size="2" color="gray" align="center">
          {scope === 'following'
            ? 'Follow people whose work you like and it will show up here.'
            : scope === 'communities'
              ? 'Join a community to see work its members share.'
              : 'Check back soon.'}
        </Text>
        {scope === 'communities' && <Button size="2" onClick={() => navigate('/community')}>Browse communities</Button>}
      </Flex>
    )
  }

  return (
    <Flex direction="column" gap="4" px="5" pb="6">
      {data.fallback && <Text size="1" color="gray">Showing popular work while we learn your interests.</Text>}
      {data.works.map((w) => (
        <WorkCard key={w.id} work={w} onOpen={() => navigate(`/work/${w.id}`)} />
      ))}
      {hasNextPage && (
        <Flex justify="center" pt="2">
          <Button size="2" variant="soft" disabled={isFetchingNextPage} onClick={() => fetchNextPage()}>
            {isFetchingNextPage ? 'Loading…' : 'Load more'}
          </Button>
        </Flex>
      )}
    </Flex>
  )
}

export default function WorkScreen() {
  const navigate = useNavigate()
  const [scope, setScope] = useState('discover')
  const [sort, setSort] = useState('recommended')

  return (
    <PhoneShell footer={<BottomNav />}>
      <VisuallyHidden><Heading>Work</Heading></VisuallyHidden>
      <Flex direction="column" pt="1" gap="4">
        <Flex align="center" justify="between" px="5">
          <Flex align="center" gap="4" style={{ overflowX: 'auto' }} className="no-scrollbar">
            {WORK_SCOPES.map((s) => (
              <Text
                key={s.key}
                size="3"
                weight="bold"
                className="tap-target"
                onClick={() => setScope(s.key)}
                style={{ color: scope === s.key ? 'var(--accent-9)' : 'var(--gray-11)', whiteSpace: 'nowrap' }}
              >
                {s.label}
              </Text>
            ))}
          </Flex>
          <Flex gap="2">
            <Button size="1" variant="soft" onClick={() => navigate('/work/analytics')}>Analytics</Button>
            <Button size="1" radius="full" onClick={() => navigate('/work/new')}>+ Add Work</Button>
          </Flex>
        </Flex>

        <Flex gap="2" px="5" style={{ overflowX: 'auto' }} className="no-scrollbar">
          {WORK_SORTS.map((s) => (
            <Chip key={s.key} label={s.label} selected={sort === s.key} onClick={() => setSort(s.key)} />
          ))}
        </Flex>

        <QueryBoundary key={`${scope}-${sort}`}>
          <WorkFeed scope={scope} sort={sort} />
        </QueryBoundary>
      </Flex>
    </PhoneShell>
  )
}
