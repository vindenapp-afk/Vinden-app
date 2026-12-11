import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Flex, Text, Heading, IconButton, TextField, TextArea, Button, Box, Select, Callout } from '@radix-ui/themes'
import { ArrowLeftIcon, ExclamationTriangleIcon } from '@radix-ui/react-icons'
import PhoneShell from '../../components/PhoneShell.jsx'
import { useCreateCompany } from '../../services/company.hooks.js'
import { goBack } from '../../utils/goBack.js'
import {
  COMPANY_SIZES, SIZE_LABELS,
  COMPANY_TYPES, TYPE_LABELS,
  INVESTMENT_STAGES, STAGE_LABELS,
} from '../../services/company.js'

const DESC_MAX = 100

function csv(s) {
  return s.split(/[\n,]/).map((x) => x.trim()).filter(Boolean)
}

export default function CreateCompanyFormScreen() {
  const navigate = useNavigate()
  const create = useCreateCompany()
  const [name, setName] = useState('')
  const [tagline, setTagline] = useState('')
  const [description, setDescription] = useState('')
  const [industryTags, setIndustryTags] = useState('')
  const [size, setSize] = useState('none')
  const [companyType, setCompanyType] = useState('none')
  const [websiteUrl, setWebsiteUrl] = useState('')
  const [investmentStage, setInvestmentStage] = useState('none')
  const [locations, setLocations] = useState('')
  const [benefits, setBenefits] = useState('')
  const [error, setError] = useState(null)

  const canSave = name.trim().length > 0 && description.length <= DESC_MAX && !create.isPending

  const submit = () => {
    if (!canSave) {
      setError(name.trim() ? `Description must be ${DESC_MAX} characters or fewer.` : 'Company name is required.')
      return
    }
    setError(null)
    const body = {
      name: name.trim(),
      ...(tagline.trim() ? { tagline: tagline.trim() } : {}),
      ...(description.trim() ? { description: description.trim() } : {}),
      ...(csv(industryTags).length ? { industryTags: csv(industryTags).slice(0, 10) } : {}),
      ...(size !== 'none' ? { size } : {}),
      ...(companyType !== 'none' ? { companyType } : {}),
      ...(websiteUrl.trim() ? { websiteUrl: websiteUrl.trim() } : {}),
      ...(investmentStage !== 'none' ? { investmentStage } : {}),
      ...(csv(locations).length ? { locations: csv(locations).slice(0, 10) } : {}),
      ...(csv(benefits).length ? { benefits: csv(benefits).slice(0, 15) } : {}),
    }
    create.mutate(body, {
      onSuccess: (res) => navigate(res?.id ? `/company/${res.id}` : '/work'),
      onError: (err) => setError(err?.message || 'Could not create the company.'),
    })
  }

  return (
    <PhoneShell>
      <Flex direction="column" style={{ flex: 1 }}>
        <Flex align="center" justify="between" px="4" py="3" flexShrink="0" style={{ borderBottom: '1px solid var(--gray-4)' }}>
          <IconButton variant="ghost" color="gray" onClick={() => goBack(navigate)} aria-label="Back">
            <ArrowLeftIcon width="20" height="20" />
          </IconButton>
          <Heading as="h1" size="4">Create a Company</Heading>
          <Button size="2" disabled={!canSave} onClick={submit}>
            {create.isPending ? 'Creating…' : 'Create'}
          </Button>
        </Flex>

        <Flex direction="column" px="4" pt="4" pb="6" gap="5" style={{ flex: 1, overflowY: 'auto' }}>
          {error && (
            <Callout.Root color="red" size="1">
              <Callout.Icon><ExclamationTriangleIcon /></Callout.Icon>
              <Callout.Text>{error}</Callout.Text>
            </Callout.Root>
          )}

          <Box>
            <Text size="2" weight="bold" style={{ display: 'block', marginBottom: 8 }}>Company name *</Text>
            <TextField.Root size="3" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Terra Solutions" aria-label="Company name" />
          </Box>

          <Box>
            <Text size="2" weight="bold" style={{ display: 'block', marginBottom: 8 }}>Tagline</Text>
            <TextField.Root size="3" value={tagline} onChange={(e) => setTagline(e.target.value)} placeholder="One line about what you do" aria-label="Tagline" />
          </Box>

          <Box>
            <Text size="2" weight="bold" style={{ display: 'block', marginBottom: 8 }}>
              Description <Text color="gray" weight="regular">({description.length}/{DESC_MAX})</Text>
            </Text>
            <TextArea variant="soft" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={DESC_MAX} placeholder="A short summary" aria-label="Description" style={{ minHeight: 70 }} />
          </Box>

          <Box>
            <Text size="2" weight="bold" style={{ display: 'block', marginBottom: 8 }}>Industry tags <Text color="gray" weight="regular">(comma separated)</Text></Text>
            <TextField.Root size="3" value={industryTags} onChange={(e) => setIndustryTags(e.target.value)} placeholder="fintech, payments" aria-label="Industry tags" />
          </Box>

          <Flex gap="3">
            <Box style={{ flex: 1 }}>
              <Text size="2" weight="bold" style={{ display: 'block', marginBottom: 8 }}>Size</Text>
              <Select.Root value={size} onValueChange={setSize}>
                <Select.Trigger aria-label="Company size" style={{ width: '100%' }} />
                <Select.Content>
                  <Select.Item value="none">Not set</Select.Item>
                  {COMPANY_SIZES.map((s) => <Select.Item key={s} value={s}>{SIZE_LABELS[s]}</Select.Item>)}
                </Select.Content>
              </Select.Root>
            </Box>
            <Box style={{ flex: 1 }}>
              <Text size="2" weight="bold" style={{ display: 'block', marginBottom: 8 }}>Type</Text>
              <Select.Root value={companyType} onValueChange={setCompanyType}>
                <Select.Trigger aria-label="Company type" style={{ width: '100%' }} />
                <Select.Content>
                  <Select.Item value="none">Not set</Select.Item>
                  {COMPANY_TYPES.map((t) => <Select.Item key={t} value={t}>{TYPE_LABELS[t]}</Select.Item>)}
                </Select.Content>
              </Select.Root>
            </Box>
          </Flex>

          <Box>
            <Text size="2" weight="bold" style={{ display: 'block', marginBottom: 8 }}>Investment stage</Text>
            <Select.Root value={investmentStage} onValueChange={setInvestmentStage}>
              <Select.Trigger aria-label="Investment stage" style={{ width: '100%' }} />
              <Select.Content>
                <Select.Item value="none">Not set</Select.Item>
                {INVESTMENT_STAGES.map((s) => <Select.Item key={s} value={s}>{STAGE_LABELS[s]}</Select.Item>)}
              </Select.Content>
            </Select.Root>
          </Box>

          <Box>
            <Text size="2" weight="bold" style={{ display: 'block', marginBottom: 8 }}>Website</Text>
            <TextField.Root size="3" value={websiteUrl} onChange={(e) => setWebsiteUrl(e.target.value)} placeholder="https://…" aria-label="Website" />
          </Box>

          <Box>
            <Text size="2" weight="bold" style={{ display: 'block', marginBottom: 8 }}>Locations <Text color="gray" weight="regular">(comma separated)</Text></Text>
            <TextField.Root size="3" value={locations} onChange={(e) => setLocations(e.target.value)} placeholder="Bengaluru, Remote" aria-label="Locations" />
          </Box>

          <Box>
            <Text size="2" weight="bold" style={{ display: 'block', marginBottom: 8 }}>Benefits <Text color="gray" weight="regular">(comma separated)</Text></Text>
            <TextField.Root size="3" value={benefits} onChange={(e) => setBenefits(e.target.value)} placeholder="Health cover, Learning budget" aria-label="Benefits" />
          </Box>
        </Flex>
      </Flex>
    </PhoneShell>
  )
}
