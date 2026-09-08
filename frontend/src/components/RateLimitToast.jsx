import { Text, Box } from '@radix-ui/themes'

// The soft rate-limit nudge from Figma's Vouch Flow ("Vouch / Rate-limit
// soft warn") — shown as a dark toast layered over the work card after
// someone vouches several times in one session.
export default function RateLimitToast({ show }) {
  if (!show) return null
  return (
    <Box
      style={{
        background: 'var(--gray-12)',
        color: 'white',
        borderRadius: 'var(--radius-4)',
        padding: '14px 16px',
        marginTop: 12,
      }}
    >
      <Text size="2" style={{ color: 'white', lineHeight: 1.5 }}>
        You&apos;ve vouched a lot today. Take a moment — vouches from you carry more weight when they&apos;re intentional.
      </Text>
    </Box>
  )
}
