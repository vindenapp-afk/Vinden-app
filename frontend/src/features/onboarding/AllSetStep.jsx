import { Flex, Heading, Text, Button } from '@radix-ui/themes'
import PhoneShell from '../../components/PhoneShell.jsx'
import StepProgress from '../../components/StepProgress.jsx'

// Approximation of the "globe + growing plant + ladder" success illustration.
// Exact artwork wasn't recoverable while Figma's asset-export was
// rate-limited; this keeps the same palette, composition, and mood.
function WelcomeIllustration() {
  return (
    <svg width="220" height="220" viewBox="0 0 220 220" fill="none">
      <circle cx="110" cy="110" r="100" fill="var(--accent-3)" />
      <circle cx="110" cy="130" r="62" fill="var(--accent-9)" />
      <path d="M110 130 Q95 90 108 55" stroke="#3E9B5C" strokeWidth="6" fill="none" strokeLinecap="round" />
      <ellipse cx="112" cy="55" rx="14" ry="20" fill="#4CAF6B" />
      <ellipse cx="96" cy="70" rx="10" ry="15" fill="#5FBF7C" transform="rotate(-30 96 70)" />
      <ellipse cx="126" cy="70" rx="10" ry="15" fill="#5FBF7C" transform="rotate(30 126 70)" />
      <rect x="130" y="95" width="6" height="55" fill="#BFD4E8" />
      <circle cx="70" cy="60" r="6" fill="white" opacity="0.8" />
      <circle cx="150" cy="45" r="4" fill="white" opacity="0.7" />
      <circle cx="45" cy="100" r="4" fill="white" opacity="0.6" />
      <circle cx="98" cy="112" r="9" fill="#F4B183" />
      <rect x="93" y="120" width="10" height="18" rx="3" fill="#E67E33" />
      <circle cx="140" cy="140" r="9" fill="#8D6E63" />
      <rect x="135" y="148" width="10" height="18" rx="3" fill="#5B4F44" />
    </svg>
  )
}

export default function AllSetStep({ onFinish }) {
  return (
    <PhoneShell>
      <Flex height="16px" />
      <StepProgress total={5} current={5} />
      <Flex direction="column" flexGrow="1" align="center" justify="center" px="6" gap="4">
        <WelcomeIllustration />
        <Heading size="6" weight="bold" align="center">
          Welcome to Your New Beginning
        </Heading>
        <Text size="2" color="gray" align="center">
          Start exploring communities, events, and opportunities made just for you. Hatch your journey now.
        </Text>
      </Flex>
      <Flex px="5" pb="5">
        <Button size="3" style={{ width: '100%' }} onClick={onFinish}>
          Let&apos;s start
        </Button>
      </Flex>
    </PhoneShell>
  )
}
