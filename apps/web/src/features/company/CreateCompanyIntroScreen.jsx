import { useNavigate } from 'react-router-dom'
import { Flex, Text, Heading, IconButton, Button, Box } from '@radix-ui/themes'
import { ArrowLeftIcon, RocketIcon } from '@radix-ui/react-icons'
import PhoneShell from '../../components/PhoneShell.jsx'
import { goBack } from '../../utils/goBack.js'

// Figma's "Create a Company" intro frame — an illustration + "Start
// Small, Dream Big" headline, mirroring the empty-state CTA pattern the
// Work upload flow already uses elsewhere in this app.
export default function CreateCompanyIntroScreen() {
  const navigate = useNavigate()

  return (
    <PhoneShell>
      <Flex direction="column" style={{ flex: 1 }}>
        <Flex align="center" px="5" py="3" flexShrink="0">
          <IconButton variant="ghost" color="gray" onClick={() => goBack(navigate)} aria-label="Back">
            <ArrowLeftIcon width="20" height="20" />
          </IconButton>
        </Flex>

        <Flex direction="column" align="center" justify="center" flexGrow="1" gap="4" px="6">
          <Box
            style={{
              width: 120,
              height: 120,
              borderRadius: 'var(--radius-6)',
              background: 'linear-gradient(135deg,#F59E0B,#F97316)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <RocketIcon width="48" height="48" style={{ color: 'white' }} />
          </Box>
          <Heading size="7" align="center">Start Small, Dream Big</Heading>
          <Text size="2" color="gray" align="center">
            Companies deserve the spotlight too. Start by launching your product on Vinden and let the world experience what you&apos;ve built.
            Whether it&apos;s a tool, an app, or a service — this is your space to shine.
          </Text>
          <Button size="3" mt="4" onClick={() => navigate('/company/new/form')}>
            + Create a Company
          </Button>
        </Flex>
      </Flex>
    </PhoneShell>
  )
}
