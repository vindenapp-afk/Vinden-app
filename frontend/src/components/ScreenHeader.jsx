import { Flex, IconButton, Heading, Text } from '@radix-ui/themes'
import { ArrowLeftIcon } from '@radix-ui/react-icons'

// Back arrow + title row, with an optional trailing "Skip" action —
// matches the header used on every onboarding + auth step frame.
export default function ScreenHeader({ title, onBack, onSkip, skipLabel = 'Skip' }) {
  return (
    <Flex align="center" justify="between" px="5" pb="4" flexShrink="0" gap="3">
      <Flex align="center" gap="3" style={{ minWidth: 0 }}>
        {onBack ? (
          <IconButton variant="ghost" color="gray" onClick={onBack} aria-label="Back" size="2">
            <ArrowLeftIcon width="20" height="20" />
          </IconButton>
        ) : (
          <Flex width="32px" />
        )}
        <Heading size="5" weight="bold" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {title}
        </Heading>
      </Flex>
      {onSkip ? (
        <Text
          size="2"
          color="gray"
          weight="medium"
          className="tap-target"
          onClick={onSkip}
          style={{ flexShrink: 0 }}
        >
          {skipLabel}
        </Text>
      ) : (
        <Flex width="32px" />
      )}
    </Flex>
  )
}
