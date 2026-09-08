import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Flex, Text, Heading, IconButton, TextField, TextArea, Button, Box, Checkbox, Separator } from '@radix-ui/themes'
import { ArrowLeftIcon, MagnifyingGlassIcon, LinkedInLogoIcon, TwitterLogoIcon, InstagramLogoIcon, GitHubLogoIcon, ImageIcon } from '@radix-ui/react-icons'
import PhoneShell from '../../components/PhoneShell.jsx'
import Chip from '../../components/Chip.jsx'
import { COMPANY_SIZE_OPTIONS, INVESTMENT_STAGE_OPTIONS } from '../../data/jobsData.js'
import { INDUSTRY_OPTIONS, COMPANY_TYPE_OPTIONS, LOCATION_OPTIONS, BENEFIT_OPTIONS } from '../../data/companyDashboardData.js'

const ADMIN_CANDIDATES = [
  { id: 'rohan-mehta', name: 'Rohan Mehta', avatarColor: '#0A75A6' },
  { id: 'priya-sharma', name: 'Priya Sharma', avatarColor: '#D21673' },
  { id: 'kiran-kumar', name: 'Kiran Kumar', avatarColor: '#996206' },
  { id: 'nikhil-doshi', name: 'Nikhil Doshi', avatarColor: '#167F3D' },
]
const EMPLOYEE_PREVIEW = [
  { id: 'arjun-verma', name: 'Arjun Verma', avatarColor: '#0A75A6' },
  { id: 'priya-sharma-2', name: 'Priya Sharma', avatarColor: '#D21673' },
]

function SingleChipRow({ title, options, value, onChange }) {
  return (
    <Flex direction="column" gap="2">
      <Text size="2" weight="bold">{title}</Text>
      <Flex gap="2" wrap="wrap">
        {options.map((o) => (
          <Chip key={o} label={o} selected={value === o} onClick={() => onChange(o)} />
        ))}
      </Flex>
    </Flex>
  )
}

function MultiChipRow({ title, options, values, onToggle }) {
  return (
    <Flex direction="column" gap="2">
      <Text size="2" weight="bold">{title}</Text>
      <Flex gap="2" wrap="wrap">
        {options.map((o) => (
          <Chip key={o} label={o} selected={values.includes(o)} onClick={() => onToggle(o)} />
        ))}
      </Flex>
    </Flex>
  )
}

// Figma's "Create a Company" form — a single long screen (Company
// Details -> Socials -> Assign Roles -> Investment Stage -> Culture)
// rather than a multi-step wizard. On submit this just confirms and
// returns — there's no company-list screen elsewhere in the app for a
// newly created company to appear in, so, like Work's upload flow
// confirming without a real backend, this is a mocked success state.
export default function CreateCompanyFormScreen() {
  const navigate = useNavigate()
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [industrySearch, setIndustrySearch] = useState('')
  const [industry, setIndustry] = useState(INDUSTRY_OPTIONS[0])
  const [companySize, setCompanySize] = useState(COMPANY_SIZE_OPTIONS[0])
  const [companyType, setCompanyType] = useState(COMPANY_TYPE_OPTIONS[0])
  const [website, setWebsite] = useState('')
  const [locations, setLocations] = useState(['Bengaluru'])
  const [linkedin, setLinkedin] = useState('')
  const [x, setX] = useState('')
  const [instagram, setInstagram] = useState('')
  const [github, setGithub] = useState('')
  const [adminIds, setAdminIds] = useState([])
  const [investmentStage, setInvestmentStage] = useState(INVESTMENT_STAGE_OPTIONS[0])
  const [hasPhoto, setHasPhoto] = useState(false)
  const [benefitSearch, setBenefitSearch] = useState('')
  const [benefits, setBenefits] = useState(['Health Insurance', 'Remote Work'])
  const [created, setCreated] = useState(false)

  const visibleIndustries = INDUSTRY_OPTIONS.filter((i) => i.toLowerCase().includes(industrySearch.toLowerCase()))
  const visibleBenefits = BENEFIT_OPTIONS.filter((b) => b.toLowerCase().includes(benefitSearch.toLowerCase()))

  const toggleLocation = (l) => setLocations((prev) => (prev.includes(l) ? prev.filter((x2) => x2 !== l) : [...prev, l]))
  const toggleAdmin = (id) => setAdminIds((prev) => (prev.includes(id) ? prev.filter((x2) => x2 !== id) : [...prev, id]))
  const toggleBenefit = (b) => setBenefits((prev) => (prev.includes(b) ? prev.filter((x2) => x2 !== b) : [...prev, b]))

  if (created) {
    return (
      <PhoneShell>
        <Flex direction="column" align="center" justify="center" style={{ flex: 1 }} gap="3" px="5">
          <Heading size="6" align="center">{name || 'Your company'} is live!</Heading>
          <Text size="2" color="gray" align="center">
            {name || 'Your company'} has been created. You can post jobs and manage applicants from its dashboard any time.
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
          <Heading size="5">New Company</Heading>
        </Flex>

        <Flex direction="column" px="5" gap="5">
          <Flex direction="column" gap="2">
            <Text size="2" weight="bold">Company Name</Text>
            <TextField.Root size="3" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Lumina AI" />
          </Flex>

          <Flex direction="column" gap="2">
            <Text size="2" weight="bold">Description</Text>
            <TextArea size="3" rows={4} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="What does your company do?" />
          </Flex>

          <Flex direction="column" gap="2">
            <Text size="2" weight="bold">Industry</Text>
            <TextField.Root size="3" placeholder="Search" value={industrySearch} onChange={(e) => setIndustrySearch(e.target.value)}>
              <TextField.Slot>
                <MagnifyingGlassIcon />
              </TextField.Slot>
            </TextField.Root>
            <Flex gap="2" wrap="wrap">
              {visibleIndustries.map((i) => (
                <Chip key={i} label={i} selected={industry === i} onClick={() => setIndustry(i)} />
              ))}
            </Flex>
          </Flex>

          <SingleChipRow title="Company Size" options={COMPANY_SIZE_OPTIONS} value={companySize} onChange={setCompanySize} />
          <SingleChipRow title="Company Type" options={COMPANY_TYPE_OPTIONS} value={companyType} onChange={setCompanyType} />

          <Flex direction="column" gap="2">
            <Text size="2" weight="bold">Website URL</Text>
            <TextField.Root size="3" value={website} onChange={(e) => setWebsite(e.target.value)} placeholder="www.yourcompany.com" />
          </Flex>

          <MultiChipRow title="Locations" options={LOCATION_OPTIONS} values={locations} onToggle={toggleLocation} />

          <Separator size="4" my="1" />

          <Flex direction="column" gap="3">
            <Heading size="4">Socials</Heading>
            <Flex align="center" gap="2">
              <LinkedInLogoIcon width="18" height="18" style={{ color: 'var(--gray-10)' }} />
              <TextField.Root size="2" value={linkedin} onChange={(e) => setLinkedin(e.target.value)} placeholder="linkedin.com/company/..." style={{ flex: 1 }} />
            </Flex>
            <Flex align="center" gap="2">
              <TwitterLogoIcon width="18" height="18" style={{ color: 'var(--gray-10)' }} />
              <TextField.Root size="2" value={x} onChange={(e) => setX(e.target.value)} placeholder="x.com/..." style={{ flex: 1 }} />
            </Flex>
            <Flex align="center" gap="2">
              <InstagramLogoIcon width="18" height="18" style={{ color: 'var(--gray-10)' }} />
              <TextField.Root size="2" value={instagram} onChange={(e) => setInstagram(e.target.value)} placeholder="instagram.com/..." style={{ flex: 1 }} />
            </Flex>
            <Flex align="center" gap="2">
              <GitHubLogoIcon width="18" height="18" style={{ color: 'var(--gray-10)' }} />
              <TextField.Root size="2" value={github} onChange={(e) => setGithub(e.target.value)} placeholder="github.com/..." style={{ flex: 1 }} />
            </Flex>
          </Flex>

          <Separator size="4" my="1" />

          <Flex direction="column" gap="3">
            <Heading size="4">Assign Roles</Heading>
            <Text size="2" weight="bold" color="gray">Admins</Text>
            <Flex direction="column">
              {ADMIN_CANDIDATES.map((a) => (
                <Flex key={a.id} align="center" justify="between" py="2" asChild>
                  <label className="tap-target">
                    <Flex align="center" gap="3">
                      <Flex align="center" justify="center" style={{ width: 32, height: 32, borderRadius: '50%', background: a.avatarColor, flexShrink: 0 }}>
                        <Text size="1" weight="bold" style={{ color: 'white' }}>
                          {a.name.split(' ').map((p) => p[0]).join('').slice(0, 2)}
                        </Text>
                      </Flex>
                      <Text size="2" weight="medium">{a.name}</Text>
                    </Flex>
                    <Checkbox checked={adminIds.includes(a.id)} onCheckedChange={() => toggleAdmin(a.id)} />
                  </label>
                </Flex>
              ))}
            </Flex>

            <Text size="2" weight="bold" color="gray">Employees ({EMPLOYEE_PREVIEW.length}/64)</Text>
            <Flex direction="column">
              {EMPLOYEE_PREVIEW.map((e) => (
                <Flex key={e.id} align="center" gap="3" py="2">
                  <Flex align="center" justify="center" style={{ width: 32, height: 32, borderRadius: '50%', background: e.avatarColor, flexShrink: 0 }}>
                    <Text size="1" weight="bold" style={{ color: 'white' }}>
                      {e.name.split(' ').map((p) => p[0]).join('').slice(0, 2)}
                    </Text>
                  </Flex>
                  <Text size="2">{e.name}</Text>
                </Flex>
              ))}
            </Flex>
          </Flex>

          <SingleChipRow title="Investment Stage" options={INVESTMENT_STAGE_OPTIONS} value={investmentStage} onChange={setInvestmentStage} />

          <Separator size="4" my="1" />

          <Flex direction="column" gap="3">
            <Heading size="4">Culture</Heading>
            <Button size="2" variant="soft" onClick={() => setHasPhoto(true)}>
              <ImageIcon /> {hasPhoto ? 'Photo Uploaded' : 'Upload Photo'}
            </Button>
            {hasPhoto && <Box style={{ height: 100, borderRadius: 'var(--radius-3)', background: 'linear-gradient(135deg,#1E3A8A,#2563EB)' }} />}

            <Text size="2" weight="bold">Benefits</Text>
            <TextField.Root size="3" placeholder="Search" value={benefitSearch} onChange={(e) => setBenefitSearch(e.target.value)}>
              <TextField.Slot>
                <MagnifyingGlassIcon />
              </TextField.Slot>
            </TextField.Root>
            <Flex gap="2" wrap="wrap">
              {visibleBenefits.map((b) => (
                <Chip key={b} label={b} selected={benefits.includes(b)} onClick={() => toggleBenefit(b)} />
              ))}
            </Flex>
          </Flex>

          <Button size="3" mt="2" disabled={!name.trim()} onClick={() => setCreated(true)}>
            Create Company
          </Button>
        </Flex>
      </Flex>
    </PhoneShell>
  )
}
