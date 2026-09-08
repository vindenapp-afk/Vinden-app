import { Flex, Text, Box, Badge, IconButton, DropdownMenu } from '@radix-ui/themes'
import { CheckCircledIcon, ChatBubbleIcon, DotsHorizontalIcon, EyeOpenIcon, ClockIcon } from '@radix-ui/react-icons'
import { Handshake, Repeat2, Share2, Link as LinkIcon, Flag } from 'lucide-react'
import Chip from './Chip.jsx'

const STATUS_BADGE = {
  open: { label: 'Open to opportunities', color: 'blue' },
  match: { label: 'You look like a match', color: 'amber' },
  collab: { label: 'Need collaborators', color: 'orange' },
  hire: { label: 'Looking to hire', color: 'red' },
}

// The "show your work" portfolio/case-study post card used in the Work
// section feed — distinct from the Home feed's PostCard: it carries a
// verification score, skill tags, an "open to opportunities" style status,
// and a peer "vouch" count instead of a like count.
export default function WorkPostCard({ post, onOpen, onVouch }) {
  const status = STATUS_BADGE[post.status]

  return (
    <Box
      style={{
        border: '1px solid var(--gray-5)',
        borderRadius: 'var(--radius-4)',
        padding: 16,
        background: 'var(--color-surface)',
      }}
    >
      <Flex align="center" justify="between">
        <Flex align="center" gap="2" style={{ minWidth: 0 }}>
          <Box style={{ width: 40, height: 40, borderRadius: '50%', background: post.author.avatarColor, flexShrink: 0 }} />
          <Flex direction="column" style={{ minWidth: 0 }}>
            <Flex align="center" gap="1">
              <Text size="2" weight="bold" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {post.author.name}
              </Text>
              <Text size="2" color="gray">
                @ {post.author.company}
              </Text>
            </Flex>
            <Text size="1" color="gray">
              {post.postedTime} · {post.viewsLabel}
            </Text>
          </Flex>
        </Flex>
        <DropdownMenu.Root>
          <DropdownMenu.Trigger>
            <IconButton variant="ghost" color="gray" size="1" aria-label="More" onClick={(e) => e.stopPropagation()}>
              <DotsHorizontalIcon />
            </IconButton>
          </DropdownMenu.Trigger>
          <DropdownMenu.Content align="end">
            <DropdownMenu.Item>
              <Share2 size={14} /> Share
            </DropdownMenu.Item>
            <DropdownMenu.Item>
              <LinkIcon size={14} /> Copy Link
            </DropdownMenu.Item>
            <DropdownMenu.Separator />
            <DropdownMenu.Item color="red">
              <Flag size={14} /> Report
            </DropdownMenu.Item>
          </DropdownMenu.Content>
        </DropdownMenu.Root>
      </Flex>

      <Text size="4" weight="bold" mt="3" className="tap-target" onClick={onOpen} style={{ display: 'block' }}>
        {post.title}
      </Text>

      <Flex align="center" gap="1" mt="2">
        {post.pendingVerification ? (
          <Badge color="amber" variant="soft" radius="full">
            <ClockIcon /> Will verify after publish
          </Badge>
        ) : (
          <Badge color="green" variant="soft" radius="full">
            <CheckCircledIcon /> Verified · score {post.verifiedScore}
          </Badge>
        )}
      </Flex>

      <Flex align="center" gap="3" mt="2">
        <Text size="1" color="gray">
          🗂 {post.category}
        </Text>
        <Text size="1" color="gray">
          📅 {post.date}
        </Text>
      </Flex>

      <Text
        size="2"
        color="gray"
        mt="2"
        style={{ display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}
      >
        {post.description}
      </Text>

      {post.link && (
        <Text size="2" mt="1" style={{ color: 'var(--accent-9)', display: 'block' }}>
          🔗 {post.link}
        </Text>
      )}

      <Box
        mt="3"
        onClick={onOpen}
        className="tap-target"
        aria-label={`Open ${post.title}`}
        style={{ height: 170, borderRadius: 'var(--radius-3)', background: post.cover, flexShrink: 0 }}
      />

      <Flex align="center" gap="2" mt="3" wrap="wrap">
        {status && (
          <Badge color={status.color} variant="soft" radius="full" style={{ whiteSpace: 'normal', textAlign: 'left', maxWidth: '100%' }}>
            💼 {status.label}
            {post.statusDetail ? `: ${post.statusDetail}` : ''}
          </Badge>
        )}
        {post.tags.map((t) => (
          <Chip key={t} label={t} selected={false} />
        ))}
      </Flex>

      <Flex align="center" gap="4" mt="3">
        <Flex align="center" gap="1" className="tap-target" onClick={(e) => { e.stopPropagation(); onVouch?.() }}>
          <Handshake size={16} color="var(--gray-10)" />
          <Text size="2" color="gray">
            Vouch {post.vouches}
          </Text>
        </Flex>
        <Flex align="center" gap="1">
          <ChatBubbleIcon width="16" height="16" style={{ color: 'var(--gray-10)' }} />
          <Text size="2" color="gray">
            {post.comments}
          </Text>
        </Flex>
        <Flex align="center" gap="1">
          <EyeOpenIcon width="16" height="16" style={{ color: 'var(--gray-10)' }} />
          <Text size="2" color="gray">
            {post.views}
          </Text>
        </Flex>
        <Flex align="center" gap="1">
          <Repeat2 size={16} color="var(--gray-10)" />
          <Text size="2" color="gray">
            {post.reposts}
          </Text>
        </Flex>
      </Flex>

      {post.communities?.length > 0 && (
        <Flex gap="2" mt="3" wrap="wrap">
          {post.communities.map((c) => (
            <Badge key={c.name} color={c.color} variant="soft" radius="full">
              {c.name}
            </Badge>
          ))}
        </Flex>
      )}
    </Box>
  )
}
