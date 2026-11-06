import { useState } from 'react'
import { ScrollView } from 'react-native'
import { router } from 'expo-router'
import { Box, Text, IconButton, TextField, TextArea, Button, Select } from '@hatch/ui'
import { useCreateCompany } from '../../services/company.hooks'
import { COMPANY_SIZES, SIZE_LABELS, COMPANY_TYPES, TYPE_LABELS, INVESTMENT_STAGES, STAGE_LABELS } from '../../services/company'

const DESC_MAX = 100
const NONE = '__none__'

function csv(s: string) {
  return s.split(/[\n,]/).map((x) => x.trim()).filter(Boolean)
}

// Port of frontend/src/features/company/CreateCompanyFormScreen.jsx.
export default function CreateCompanyFormScreen() {
  const create = useCreateCompany()
  const [name, setName] = useState('')
  const [tagline, setTagline] = useState('')
  const [description, setDescription] = useState('')
  const [industryTags, setIndustryTags] = useState('')
  const [size, setSize] = useState(NONE)
  const [companyType, setCompanyType] = useState(NONE)
  const [websiteUrl, setWebsiteUrl] = useState('')
  const [investmentStage, setInvestmentStage] = useState(NONE)
  const [locations, setLocations] = useState('')
  const [benefits, setBenefits] = useState('')
  const [error, setError] = useState('')

  const canSave = name.trim().length > 0 && description.length <= DESC_MAX && !create.isPending

  const submit = () => {
    if (!canSave) {
      setError(name.trim() ? `Description must be ${DESC_MAX} characters or fewer.` : 'Company name is required.')
      return
    }
    setError('')
    const body = {
      name: name.trim(),
      ...(tagline.trim() ? { tagline: tagline.trim() } : {}),
      ...(description.trim() ? { description: description.trim() } : {}),
      ...(csv(industryTags).length ? { industryTags: csv(industryTags).slice(0, 10) } : {}),
      ...(size !== NONE ? { size } : {}),
      ...(companyType !== NONE ? { companyType } : {}),
      ...(websiteUrl.trim() ? { websiteUrl: websiteUrl.trim() } : {}),
      ...(investmentStage !== NONE ? { investmentStage } : {}),
      ...(csv(locations).length ? { locations: csv(locations).slice(0, 10) } : {}),
      ...(csv(benefits).length ? { benefits: csv(benefits).slice(0, 15) } : {}),
    }
    create.mutate(body, {
      onSuccess: (res: any) => router.replace(res?.id ? (`/company/${res.id}` as any) : ('/(tabs)/work' as any)),
      onError: (err: any) => setError(err?.message || 'Could not create the company.'),
    })
  }

  return (
    <Box flex={1} backgroundColor="bg">
      <Box flexDirection="row" alignItems="center" justifyContent="space-between" paddingHorizontal={4} paddingVertical={3} borderBottomWidth={1} style={{ borderColor: 'rgba(0,0,0,0.08)' }}>
        <IconButton name="arrowLeft" accessibilityLabel="Back" variant="ghost" color="neutral" onPress={() => router.back()} />
        <Text variant="title">Create a Company</Text>
        <Button size={2} disabled={!canSave} onPress={submit}>{create.isPending ? 'Creating…' : 'Create'}</Button>
      </Box>

      <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 16, paddingBottom: 48, gap: 20 }}>
        {error ? <Text variant="caption" color="dangerText">{error}</Text> : null}

        <Box gap={2}>
          <Text variant="label">Company name *</Text>
          <TextField size={3} value={name} onChangeText={setName} placeholder="e.g. Terra Solutions" accessibilityLabel="Company name" />
        </Box>

        <Box gap={2}>
          <Text variant="label">Tagline</Text>
          <TextField size={3} value={tagline} onChangeText={setTagline} placeholder="One line about what you do" accessibilityLabel="Tagline" />
        </Box>

        <Box gap={2}>
          <Text variant="label">Description ({description.length}/{DESC_MAX})</Text>
          <TextArea variant="soft" size={3} value={description} onChangeText={setDescription} maxLength={DESC_MAX} placeholder="A short summary" accessibilityLabel="Description" />
        </Box>

        <Box gap={2}>
          <Text variant="label">Industry tags (comma separated)</Text>
          <TextField size={3} value={industryTags} onChangeText={setIndustryTags} placeholder="fintech, payments" accessibilityLabel="Industry tags" />
        </Box>

        <Box flexDirection="row" gap={3}>
          <Box flex={1} gap={2}>
            <Text variant="label">Size</Text>
            <Select value={size} onValueChange={setSize} options={[{ value: NONE, label: 'Not set' }, ...COMPANY_SIZES.map((s) => ({ value: s, label: SIZE_LABELS[s] }))]} />
          </Box>
          <Box flex={1} gap={2}>
            <Text variant="label">Type</Text>
            <Select value={companyType} onValueChange={setCompanyType} options={[{ value: NONE, label: 'Not set' }, ...COMPANY_TYPES.map((t) => ({ value: t, label: TYPE_LABELS[t] }))]} />
          </Box>
        </Box>

        <Box gap={2}>
          <Text variant="label">Investment stage</Text>
          <Select value={investmentStage} onValueChange={setInvestmentStage} options={[{ value: NONE, label: 'Not set' }, ...INVESTMENT_STAGES.map((s) => ({ value: s, label: STAGE_LABELS[s] }))]} />
        </Box>

        <Box gap={2}>
          <Text variant="label">Website</Text>
          <TextField size={3} value={websiteUrl} onChangeText={setWebsiteUrl} placeholder="https://…" autoCapitalize="none" keyboardType="url" accessibilityLabel="Website" />
        </Box>

        <Box gap={2}>
          <Text variant="label">Locations (comma separated)</Text>
          <TextField size={3} value={locations} onChangeText={setLocations} placeholder="Bengaluru, Remote" accessibilityLabel="Locations" />
        </Box>

        <Box gap={2}>
          <Text variant="label">Benefits (comma separated)</Text>
          <TextField size={3} value={benefits} onChangeText={setBenefits} placeholder="Health cover, Learning budget" accessibilityLabel="Benefits" />
        </Box>
      </ScrollView>
    </Box>
  )
}
