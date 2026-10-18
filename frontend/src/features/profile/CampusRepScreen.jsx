import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Flex, Text, Heading, IconButton, TextField, Button, Box, Badge } from '@radix-ui/themes'
import { ArrowLeftIcon } from '@radix-ui/react-icons'
import { GraduationCap } from 'lucide-react'
import PhoneShell from '../../components/PhoneShell.jsx'

export default function CampusRepScreen() {
  const navigate = useNavigate()
  const [college, setCollege] = useState('')
  const [applied, setApplied] = useState(false)

  if (applied) {
    return (
      <PhoneShell>
        <Flex align="center" px="5" py="3" flexShrink="0">
          <IconButton variant="ghost" color="gray" onClick={() => navigate(-1)} aria-label="Back">
            <ArrowLeftIcon width="20" height="20" />
          </IconButton>
        </Flex>
        <Flex direction="column" align="center" justify="center" flexGrow="1" gap="3" px="5">
          <Flex align="center" justify="center" style={{ width: 72, height: 72, borderRadius: '50%', background: 'var(--indigo-3)' }}>
            <GraduationCap size={32} style={{ color: 'var(--indigo-9)' }} />
          </Flex>
          <Badge color="green" variant="soft" size="2">Application received</Badge>
          <Heading size="6" align="center">You&apos;re on the list!</Heading>
          <Text size="2" color="gray" align="center">
            We&apos;ll review your application for {college || 'your college'} and get back to you over email within a few days.
          </Text>
          <Button size="3" mt="2" onClick={() => navigate('/settings')}>Back to Settings</Button>
        </Flex>
      </PhoneShell>
    )
  }

  return (
    <PhoneShell>
      <Flex direction="column" pb="6">
        <Flex align="center" gap="3" px="5" py="3" flexShrink="0">
          <IconButton variant="ghost" color="gray" onClick={() => navigate(-1)} aria-label="Back">
            <ArrowLeftIcon width="20" height="20" />
          </IconButton>
          <Heading size="5">Campus Representative</Heading>
        </Flex>

        <Flex direction="column" align="center" px="5" gap="4" pb="4">
          <Flex align="center" justify="center" style={{ width: 88, height: 88, borderRadius: 'var(--radius-5)', background: 'linear-gradient(135deg,#4338CA,#7C3AED)' }}>
            <GraduationCap size={40} style={{ color: 'white' }} />
          </Flex>
          <Heading size="5" align="center">Become a Vinden Campus Rep</Heading>
          <Text size="2" color="gray" align="center">
            Represent Vinden at your college, host events, and help other students discover the community — all while building your own leadership story.
          </Text>
        </Flex>

        <Flex direction="column" px="5" gap="5">
          <Flex direction="column" gap="2">
            <Text size="2" weight="bold">College Name</Text>
            <TextField.Root size="3" value={college} onChange={(e) => setCollege(e.target.value)} placeholder="e.g. IIT Mumbai" />
          </Flex>
          <Box>
            <Button size="3" style={{ width: '100%' }} disabled={!college.trim()} onClick={() => setApplied(true)}>
              Apply Now
            </Button>
          </Box>
        </Flex>
      </Flex>
    </PhoneShell>
  )
}
