import { Flex, Box } from '@radix-ui/themes'

// Segmented progress bar used across onboarding + auth multi-step flows.
export default function StepProgress({ total, current }) {
  return (
    <Flex gap="2" px="5" pb="4" flexShrink="0">
      {Array.from({ length: total }).map((_, i) => (
        <Box
          key={i}
          style={{
            height: 4,
            flex: 1,
            borderRadius: 999,
            background: i < current ? 'var(--accent-9)' : 'var(--gray-4)',
            transition: 'background 150ms ease',
          }}
        />
      ))}
    </Flex>
  )
}
