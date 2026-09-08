import { Flex, Heading, Text, Badge, IconButton } from '@radix-ui/themes'
import { ArrowLeftIcon } from '@radix-ui/react-icons'
import { useNavigate } from 'react-router-dom'
import PhoneShell from '../../components/PhoneShell.jsx'
import BottomNav from '../../components/BottomNav.jsx'

// Placeholder for a screen that's a real, navigable route but wasn't built
// out this pass. Used two ways: as a bottom-nav tab root (shows the tab
// bar, no back arrow), or as a sub-flow reached from a back arrow — pass
// `withBack` for the latter so it gets a header instead of a tab bar.
export default function ComingSoonScreen({ title, description, withBack = false }) {
  const navigate = useNavigate()

  if (withBack) {
    return (
      <PhoneShell>
        <Flex align="center" px="5" py="3" flexShrink="0">
          <IconButton variant="ghost" color="gray" onClick={() => navigate(-1)} aria-label="Back">
            <ArrowLeftIcon width="20" height="20" />
          </IconButton>
        </Flex>
        <Flex direction="column" align="center" justify="center" flexGrow="1" gap="3" px="5">
          <Badge color="gray" variant="soft" size="2">Coming soon</Badge>
          <Heading size="6" align="center">{title}</Heading>
          <Text size="2" color="gray" align="center">{description}</Text>
        </Flex>
      </PhoneShell>
    )
  }

  return (
    <PhoneShell footer={<BottomNav />}>
      <Flex direction="column" align="center" justify="center" flexGrow="1" gap="3" px="5">
        <Badge color="gray" variant="soft" size="2">Coming soon</Badge>
        <Heading size="6" align="center">{title}</Heading>
        <Text size="2" color="gray" align="center">{description}</Text>
      </Flex>
    </PhoneShell>
  )
}
