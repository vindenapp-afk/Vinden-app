import { Flex, Text } from '@radix-ui/themes'

// Static mock status bar matching the "9:41" iOS-style bar used throughout
// the Figma frames. Purely decorative chrome, no real device data.
export default function StatusBar() {
  return (
    <Flex align="center" justify="between" px="5" pt="4" pb="2" flexShrink="0">
      <Text size="2" weight="bold" style={{ letterSpacing: '-0.2px' }}>
        9:41
      </Text>
      <Flex align="center" gap="2">
        {/* signal */}
        <svg width="18" height="12" viewBox="0 0 18 12" fill="none">
          <rect x="0" y="7" width="3" height="5" rx="0.8" fill="currentColor" />
          <rect x="5" y="5" width="3" height="7" rx="0.8" fill="currentColor" />
          <rect x="10" y="3" width="3" height="9" rx="0.8" fill="currentColor" />
          <rect x="15" y="0" width="3" height="12" rx="0.8" fill="currentColor" />
        </svg>
        {/* wifi */}
        <svg width="16" height="12" viewBox="0 0 16 12" fill="none">
          <path
            d="M8 10.2C8.66 10.2 9.2 10.74 9.2 11.4C9.2 12.06 8.66 12.6 8 12.6C7.34 12.6 6.8 12.06 6.8 11.4C6.8 10.74 7.34 10.2 8 10.2Z"
            fill="currentColor"
          />
          <path
            d="M8 6.4C9.66 6.4 11.18 6.99 12.37 7.98L11.02 9.33C10.16 8.63 9.13 8.2 8 8.2C6.87 8.2 5.84 8.63 4.98 9.33L3.63 7.98C4.82 6.99 6.34 6.4 8 6.4Z"
            fill="currentColor"
          />
          <path
            d="M8 2.4C10.83 2.4 13.41 3.46 15.36 5.2L14.02 6.54C12.38 5.09 10.29 4.2 8 4.2C5.71 4.2 3.62 5.09 1.98 6.54L0.64 5.2C2.59 3.46 5.17 2.4 8 2.4Z"
            fill="currentColor"
          />
        </svg>
        {/* battery */}
        <svg width="24" height="12" viewBox="0 0 24 12" fill="none">
          <rect x="0.5" y="0.5" width="20" height="11" rx="2.5" stroke="currentColor" opacity="0.4" />
          <rect x="2" y="2" width="17" height="8" rx="1.5" fill="currentColor" />
          <rect x="22" y="4" width="1.5" height="4" rx="0.75" fill="currentColor" opacity="0.4" />
        </svg>
      </Flex>
    </Flex>
  )
}
