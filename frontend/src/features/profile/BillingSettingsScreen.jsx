import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Flex, Text, Heading, IconButton, Button, Box, Separator, Badge } from '@radix-ui/themes'
import { ArrowLeftIcon, DownloadIcon } from '@radix-ui/react-icons'
import { CreditCard } from 'lucide-react'
import PhoneShell from '../../components/PhoneShell.jsx'
import { INVOICES } from '../../data/settingsData.js'

export default function BillingSettingsScreen() {
  const navigate = useNavigate()
  const [isPro, setIsPro] = useState(true)
  const [downloadedId, setDownloadedId] = useState(null)

  const handleDownload = (id) => {
    setDownloadedId(id)
    setTimeout(() => setDownloadedId(null), 2000)
  }

  return (
    <PhoneShell>
      <Flex direction="column" pb="6">
        <Flex align="center" gap="3" px="5" py="3" flexShrink="0">
          <IconButton variant="ghost" color="gray" onClick={() => navigate(-1)} aria-label="Back">
            <ArrowLeftIcon width="20" height="20" />
          </IconButton>
          <Heading size="5">Billing & Payments</Heading>
        </Flex>

        <Flex direction="column" px="5" gap="6">
          <Flex direction="column" gap="3">
            <Heading as="h2" size="4">Payment Method</Heading>
            <Flex align="center" justify="between" style={{ border: '1px solid var(--gray-5)', borderRadius: 'var(--radius-3)', padding: 14 }}>
              <Flex align="center" gap="3">
                <CreditCard size={20} style={{ color: 'var(--gray-11)' }} />
                <Box>
                  <Text size="2" weight="bold" style={{ display: 'block' }}>Visa •••• 4242</Text>
                  <Text size="1" color="gray">Expires 08/28</Text>
                </Box>
              </Flex>
              <Text size="2" color="accent" weight="medium" className="tap-target">Update</Text>
            </Flex>
          </Flex>

          <Separator size="4" my="1" />

          <Flex direction="column" gap="3">
            <Flex align="center" justify="between">
              <Heading as="h2" size="4">Subscription</Heading>
              {isPro && <Badge color="indigo" variant="soft">Vinden Pro</Badge>}
            </Flex>
            <Text size="2" color="gray">
              {isPro ? 'You&apos;re on Vinden Pro — unlimited posts, analytics, and priority job matching.' : 'You&apos;re on the free plan.'}
            </Text>
            <Button size="3" variant="soft" color={isPro ? 'red' : undefined} onClick={() => setIsPro((v) => !v)}>
              {isPro ? 'Downgrade to Free' : 'Upgrade to Vinden Pro'}
            </Button>
          </Flex>

          <Separator size="4" my="1" />

          <Flex direction="column" gap="3">
            <Heading as="h2" size="4">Invoices</Heading>
            {INVOICES.length === 0 ? (
              <Text size="2" color="gray">No invoices yet.</Text>
            ) : (
              INVOICES.map((inv) => (
                <Flex key={inv.id} align="center" justify="between">
                  <Text size="2">{inv.date}</Text>
                  <Button size="2" variant="soft" onClick={() => handleDownload(inv.id)}>
                    <DownloadIcon /> {downloadedId === inv.id ? 'Downloaded' : 'Download'}
                  </Button>
                </Flex>
              ))
            )}
          </Flex>
        </Flex>
      </Flex>
    </PhoneShell>
  )
}
