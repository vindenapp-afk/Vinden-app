import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Flex, Text, Heading, IconButton, TextField, TextArea, Button, Box, Checkbox, Callout } from '@radix-ui/themes'
import { Cross2Icon, ExclamationTriangleIcon } from '@radix-ui/react-icons'
import PhoneShell from '../../components/PhoneShell.jsx'
import Chip from '../../components/Chip.jsx'
import { useAuth } from '../../state/AuthProvider.jsx'
import { useCreateCompanyJob } from '../../services/company.hooks.js'
import { EMPLOYMENT_TYPES, WORK_MODES } from '../../services/company.js'
import { goBack } from '../../utils/goBack.js'

function ChipRow({ title, options, value, onChange }) {
  return (
    <Box>
      <Text size="2" weight="bold" style={{ display: 'block', marginBottom: 8 }}>{title}</Text>
      <Flex gap="2" wrap="wrap">
        {options.map((o) => (
          <Chip key={o.key} label={o.label} selected={value === o.key} onClick={() => onChange(o.key)} />
        ))}
      </Flex>
    </Box>
  )
}

export default function NewJobScreen() {
  const navigate = useNavigate()
  const { id: companyId } = useParams()
  const { user } = useAuth()
  const create = useCreateCompanyJob(companyId)

  const [roleTitle, setRoleTitle] = useState('')
  const [employmentType, setEmploymentType] = useState('full_time')
  const [workMode, setWorkMode] = useState('remote')
  const [skills, setSkills] = useState('')
  const [locations, setLocations] = useState('')
  const [salaryMin, setSalaryMin] = useState('')
  const [salaryMax, setSalaryMax] = useState('')
  const [description, setDescription] = useState('')
  const [visaSponsorship, setVisaSponsorship] = useState(false)
  const [urgent, setUrgent] = useState(false)
  const [error, setError] = useState(null)

  const skillList = skills.split(/[\n,]/).map((s) => s.trim()).filter(Boolean)
  const canSave = roleTitle.trim().length > 0 && skillList.length > 0 && !create.isPending

  const submit = (status) => {
    if (!canSave) {
      setError(roleTitle.trim() ? 'Add at least one required skill.' : 'A role title is required.')
      return
    }
    setError(null)
    const body = {
      roleTitle: roleTitle.trim(),
      employmentType,
      workMode,
      skills: skillList.slice(0, 20),
      hiringContactId: user?.id,
      status,
      visaSponsorship,
      urgency: urgent ? 'hiring_urgently' : 'none',
      ...(locations.split(/[\n,]/).map((l) => l.trim()).filter(Boolean).length
        ? { locations: locations.split(/[\n,]/).map((l) => l.trim()).filter(Boolean).slice(0, 5) }
        : {}),
      ...(salaryMin !== '' && Number(salaryMin) >= 0 ? { salaryMin: Math.round(Number(salaryMin)) } : {}),
      ...(salaryMax !== '' && Number(salaryMax) >= 0 ? { salaryMax: Math.round(Number(salaryMax)) } : {}),
      ...(description.trim() ? { description: description.trim() } : {}),
    }
    create.mutate(body, {
      onSuccess: (res) => {
        // POST /companies/:id/jobs answers { id, status } (panel rows use `jobId`).
        const newJobId = res?.jobId ?? res?.id
        navigate(newJobId ? `/company/${companyId}/dashboard/jobs/${newJobId}` : `/company/${companyId}/dashboard`)
      },
      onError: (err) => setError(err?.message || 'Could not create the job.'),
    })
  }

  return (
    <PhoneShell>
      <Flex direction="column" style={{ flex: 1 }}>
        <Flex align="center" justify="between" px="4" py="3" flexShrink="0" style={{ borderBottom: '1px solid var(--gray-4)' }}>
          <IconButton variant="ghost" color="gray" onClick={() => goBack(navigate)} aria-label="Close">
            <Cross2Icon width="20" height="20" />
          </IconButton>
          <Heading as="h2" size="4">New Job</Heading>
          <Flex gap="2">
            <Button size="2" variant="soft" disabled={!canSave} onClick={() => submit('draft')}>Draft</Button>
            <Button size="2" disabled={!canSave} onClick={() => submit('active')}>
              {create.isPending ? 'Posting…' : 'Post'}
            </Button>
          </Flex>
        </Flex>

        <Flex direction="column" px="4" pt="4" pb="6" gap="5" style={{ flex: 1, overflowY: 'auto' }}>
          {error && (
            <Callout.Root color="red" size="1">
              <Callout.Icon><ExclamationTriangleIcon /></Callout.Icon>
              <Callout.Text>{error}</Callout.Text>
            </Callout.Root>
          )}

          <Box>
            <Text size="2" weight="bold" style={{ display: 'block', marginBottom: 8 }}>Role title *</Text>
            <TextField.Root size="3" value={roleTitle} onChange={(e) => setRoleTitle(e.target.value)} placeholder="e.g. Senior Backend Engineer" aria-label="Role title" />
          </Box>

          <ChipRow title="Employment type" options={EMPLOYMENT_TYPES} value={employmentType} onChange={setEmploymentType} />
          <ChipRow title="Work mode" options={WORK_MODES} value={workMode} onChange={setWorkMode} />

          <Box>
            <Text size="2" weight="bold" style={{ display: 'block', marginBottom: 8 }}>Required skills * <Text color="gray" weight="regular">(comma separated)</Text></Text>
            <TextField.Root size="3" value={skills} onChange={(e) => setSkills(e.target.value)} placeholder="go, postgres, kubernetes" aria-label="Required skills" />
          </Box>

          <Box>
            <Text size="2" weight="bold" style={{ display: 'block', marginBottom: 8 }}>Locations <Text color="gray" weight="regular">(comma separated)</Text></Text>
            <TextField.Root size="3" value={locations} onChange={(e) => setLocations(e.target.value)} placeholder="Bengaluru, Remote" aria-label="Locations" />
          </Box>

          <Box>
            <Text size="2" weight="bold" style={{ display: 'block', marginBottom: 8 }}>Salary range (per year)</Text>
            <Flex align="center" gap="3">
              <TextField.Root size="3" type="number" min="0" value={salaryMin} onChange={(e) => setSalaryMin(e.target.value)} placeholder="Min" aria-label="Minimum salary" style={{ flex: 1 }} />
              <Text color="gray">—</Text>
              <TextField.Root size="3" type="number" min="0" value={salaryMax} onChange={(e) => setSalaryMax(e.target.value)} placeholder="Max" aria-label="Maximum salary" style={{ flex: 1 }} />
            </Flex>
          </Box>

          <Box>
            <Text size="2" weight="bold" style={{ display: 'block', marginBottom: 8 }}>Description</Text>
            <TextArea variant="soft" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="About the role, the team, what you'll do" aria-label="Description" style={{ minHeight: 90 }} />
          </Box>

          <Flex align="center" gap="2" asChild>
            <label><Checkbox checked={visaSponsorship} onCheckedChange={(v) => setVisaSponsorship(!!v)} /><Text size="2">Visa sponsorship available</Text></label>
          </Flex>
          <Flex align="center" gap="2" asChild>
            <label><Checkbox checked={urgent} onCheckedChange={(v) => setUrgent(!!v)} /><Text size="2">Mark as hiring urgently</Text></label>
          </Flex>
        </Flex>
      </Flex>
    </PhoneShell>
  )
}
