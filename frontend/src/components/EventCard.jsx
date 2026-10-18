import { Flex, Text, Box, Button, Badge, IconButton } from '@radix-ui/themes'
import { CheckCircledIcon, DotsHorizontalIcon, PersonIcon } from '@radix-ui/react-icons'

function AvatarStack({ colors }) {
  return (
    <Flex align="center">
      {colors.map((c, i) => (
        <Flex
          key={i}
          align="center"
          justify="center"
          style={{
            width: 22,
            height: 22,
            borderRadius: '50%',
            background: c,
            border: '2px solid var(--color-surface)',
            marginLeft: i === 0 ? 0 : -8,
          }}
        >
          <PersonIcon width="10" height="10" style={{ color: 'white' }} />
        </Flex>
      ))}
    </Flex>
  )
}

// Poster-style event card used both as the compact horizontal card on the
// Discover screen and the full-width card on the "View All" list — same
// underlying event data, two layouts.
export default function EventCard({ event, variant = 'compact', onOpen }) {
  const isCompact = variant === 'compact'

  return (
    <Box
      className="tap-target"
      onClick={onOpen}
      style={{
        width: isCompact ? 232 : '100%',
        flexShrink: 0,
        borderRadius: 16,
        overflow: 'hidden',
        border: '1px solid var(--gray-5)',
        background: 'var(--color-surface)',
      }}
    >
      <Box
        style={{
          position: 'relative',
          height: isCompact ? 240 : 300,
          background: event.poster,
          padding: 14,
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        {event.posterUrl && <img src={event.posterUrl} alt={event.title} loading="lazy" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} />}
        {!event.posterUrl && <>
        <Flex align="center" gap="1">
          <Text size="1" weight="bold" style={{ color: 'white' }}>
            ◆ {event.section === 'hatch' ? 'Vinden' : 'Community'}
          </Text>
        </Flex>

        {event.posterKicker && (
          <Text size="1" weight="bold" mt="2" style={{ color: '#FDA4AF' }}>
            {event.posterKicker}
          </Text>
        )}

        <Text
          size={isCompact ? '3' : '5'}
          weight="bold"
          mt="1"
          style={{ color: 'white', lineHeight: 1.25 }}
        >
          {event.posterHeadline || event.title}
        </Text>

        <Box style={{ marginTop: 'auto' }}>
          <Text size={isCompact ? '2' : '3'} weight="bold" style={{ color: 'white' }}>
            {event.host.name}
          </Text>
          {event.host.role && (
            <Text size="1" style={{ color: 'rgba(255,255,255,0.75)', display: 'block' }}>
              {event.host.role}
            </Text>
          )}
        </Box>

        <Badge
          color="pink"
          radius="full"
          style={{ position: 'absolute', top: 14, right: 14, background: 'rgba(0,0,0,0.35)', color: 'white' }}
        >
          {event.posterDateBadge} · {event.posterTimeBadge}
        </Badge>
        </>}
      </Box>

      <Flex direction="column" gap="2" p="3">
        <Text size="2" weight="bold">
          {event.title}
        </Text>
        <Text size="1" color="gray">
          {event.dateLine}
        </Text>
        <Flex align="center" justify="between">
          <Flex align="center" gap="2">
            <AvatarStack colors={['#6366F1', '#EC4899', '#22C55E']} />
            <Text size="1" color="gray">
              {event.attendeesLabel}
            </Text>
          </Flex>
          <Flex align="center" gap="2">
            {event.isAttending ? (
              <Badge color="green" variant="soft" radius="full">
                <CheckCircledIcon /> Attending
              </Badge>
            ) : (
              <Button size="1" onClick={onOpen}>
                View Event
              </Button>
            )}
            {!isCompact && (
              <IconButton variant="ghost" color="gray" size="1" aria-label={`More options for ${event.title}`} onClick={(e) => e.stopPropagation()}>
                <DotsHorizontalIcon />
              </IconButton>
            )}
          </Flex>
        </Flex>
      </Flex>
    </Box>
  )
}
