import { Flex, Text, Box, IconButton, DropdownMenu, Separator } from '@radix-ui/themes'
import { DotsHorizontalIcon, PersonIcon } from '@radix-ui/react-icons'

function NotificationText({ segments }) {
  return (
    <Text size="2">
      {segments.map((s, i) => (
        <Text
          key={i}
          as="span"
          weight={s.mention || s.highlight ? 'bold' : 'regular'}
          style={{ color: s.mention ? 'var(--accent-9)' : s.highlight ? 'var(--jade-11)' : undefined }}
        >
          {s.text}
        </Text>
      ))}
    </Text>
  )
}

function CommunityPreview({ preview }) {
  return (
    <Box style={{ border: '1px solid var(--gray-5)', borderRadius: 'var(--radius-4)', overflow: 'hidden' }}>
      <Box style={{ position: 'relative', height: 100, background: preview.cover }}>
        <Flex
          align="center"
          justify="center"
          style={{
            position: 'absolute',
            left: 16,
            bottom: -22,
            width: 44,
            height: 44,
            borderRadius: '50%',
            background: 'var(--color-surface)',
            fontSize: 20,
            boxShadow: 'var(--shadow-3)',
          }}
        >
          {preview.icon}
        </Flex>
      </Box>
      <Flex direction="column" gap="2" p="4" pt="6">
        <Text size="4" weight="bold">
          {preview.name}
        </Text>
        <Text size="2" color="gray" style={{ display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
          {preview.description}
        </Text>
        <Flex align="center" gap="2" mt="1">
          <Flex align="center">
            {preview.memberAvatars.map((c, i) => (
              <Flex
                key={i}
                align="center"
                justify="center"
                style={{
                  width: 24,
                  height: 24,
                  borderRadius: '50%',
                  background: c,
                  border: '2px solid var(--color-surface)',
                  marginLeft: i === 0 ? 0 : -8,
                }}
              >
                <PersonIcon width="11" height="11" style={{ color: 'white' }} />
              </Flex>
            ))}
          </Flex>
          <Text size="2" weight="medium">
            {preview.memberCountLabel}
          </Text>
        </Flex>
      </Flex>
    </Box>
  )
}

function PostPreview({ preview }) {
  return (
    <Box style={{ border: '1px solid var(--gray-5)', borderRadius: 'var(--radius-4)', padding: 16 }}>
      <Flex align="center" gap="2" mb="2">
        <Box style={{ width: 36, height: 36, borderRadius: '50%', background: preview.avatarColor, flexShrink: 0 }} />
        <Flex direction="column">
          <Text size="2" weight="bold">
            {preview.author}
          </Text>
          <Text size="1" color="gray">
            {preview.role}
          </Text>
        </Flex>
      </Flex>
      <Text size="1" color="gray" style={{ display: 'block', marginBottom: 8 }}>
        {preview.time}
      </Text>
      <Text
        size="2"
        style={{ display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}
      >
        {preview.text}
      </Text>
      {preview.image && <Box mt="3" style={{ height: 160, borderRadius: 'var(--radius-3)', background: preview.image }} />}
    </Box>
  )
}

function EventPreview({ preview }) {
  return (
    <Box style={{ border: '1px solid var(--gray-5)', borderRadius: 'var(--radius-4)', padding: 20, background: 'var(--accent-2)' }}>
      <Text size="2" color="gray" style={{ display: 'block', marginBottom: 8 }}>
        {preview.dateLine}
      </Text>
      <Text size="5" weight="bold" style={{ display: 'block' }}>
        {preview.title}
      </Text>
      <Text size="2" color="gray" style={{ display: 'block', marginBottom: 12 }}>
        {preview.host}
      </Text>
      <Flex align="center" gap="2">
        <Flex align="center">
          {preview.attendeeAvatars.map((c, i) => (
            <Flex
              key={i}
              align="center"
              justify="center"
              style={{
                width: 24,
                height: 24,
                borderRadius: '50%',
                background: c,
                border: '2px solid var(--color-surface)',
                marginLeft: i === 0 ? 0 : -8,
              }}
            >
              <PersonIcon width="11" height="11" style={{ color: 'white' }} />
            </Flex>
          ))}
        </Flex>
        <Text size="2" weight="medium">
          {preview.attendeesLabel}
        </Text>
      </Flex>
    </Box>
  )
}

// A single notification row, with an optional rich preview card (a joined
// community, a mentioned/liked post, or an RSVP'd event) below the
// notification text — matching the three activity types found in Figma.
export default function NotificationCard({ notification, onMarkAsRead, onDelete, onOpen }) {
  const { segments, time, preview, avatarColor, actorAvatarUrl, actorName, read } = notification

  return (
    <Flex direction="column" gap="3" py="4" style={{ opacity: read ? 0.6 : 1 }}>
      <Flex align="start" justify="between" gap="3">
        <Flex align="start" gap="2" style={{ minWidth: 0, flex: 1 }}>
          {actorAvatarUrl ? (
            <img src={actorAvatarUrl} alt="" width="32" height="32" style={{ borderRadius: '50%', objectFit: 'cover', flexShrink: 0, marginTop: 2 }} />
          ) : (
            (avatarColor || actorName) && (
              <Flex align="center" justify="center" aria-hidden="true" style={{ width: 32, height: 32, borderRadius: '50%', background: avatarColor || 'var(--gray-5)', flexShrink: 0, marginTop: 2 }}>
                {actorName && <Text size="1" weight="bold">{actorName.trim().charAt(0).toUpperCase()}</Text>}
              </Flex>
            )
          )}
          <Box
            style={{ minWidth: 0, cursor: onOpen ? 'pointer' : undefined }}
            {...(onOpen ? { role: 'link', tabIndex: 0, onClick: onOpen, onKeyDown: (e) => { if (e.key === 'Enter') onOpen() } } : {})}
          >
            <NotificationText segments={segments} />
            <Text size="1" color="gray" style={{ display: 'block', marginTop: 4 }}>
              {time}
            </Text>
          </Box>
        </Flex>
        <DropdownMenu.Root>
          <DropdownMenu.Trigger>
            <IconButton variant="ghost" color="gray" size="1" aria-label={`More options for: ${segments.map((s) => s.text).join('').trim().slice(0, 60) || 'notification'}`} style={{ flexShrink: 0 }}>
              <DotsHorizontalIcon />
            </IconButton>
          </DropdownMenu.Trigger>
          <DropdownMenu.Content align="end">
            <DropdownMenu.Item disabled={read} onClick={onMarkAsRead}>Mark as read</DropdownMenu.Item>
            <DropdownMenu.Item>Turn off notifications from this type</DropdownMenu.Item>
            <DropdownMenu.Item>Turn off notifications from this user</DropdownMenu.Item>
            <DropdownMenu.Separator />
            <DropdownMenu.Item>Mute</DropdownMenu.Item>
            <DropdownMenu.Item color="red">Report</DropdownMenu.Item>
            <DropdownMenu.Item color="red" onClick={onDelete}>Delete</DropdownMenu.Item>
          </DropdownMenu.Content>
        </DropdownMenu.Root>
      </Flex>

      {preview?.type === 'community' && <CommunityPreview preview={preview} />}
      {preview?.type === 'post' && <PostPreview preview={preview} />}
      {preview?.type === 'event' && <EventPreview preview={preview} />}

      <Separator size="4" />
    </Flex>
  )
}
