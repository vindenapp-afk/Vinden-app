import { useState, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { Flex, Text, Heading, IconButton, TextField, Button, Checkbox } from '@radix-ui/themes'
import { ArrowLeftIcon, MagnifyingGlassIcon, FileTextIcon } from '@radix-ui/react-icons'
import PhoneShell from '../../components/PhoneShell.jsx'
import Chip from '../../components/Chip.jsx'
import {
  JOB_TYPE_OPTIONS,
  WORK_PREFERENCE_OPTIONS,
  SKILL_OPTIONS,
  MARKET_OPTIONS,
  EXPERIENCE_OPTIONS,
  COMPANY_SIZE_OPTIONS,
  INVESTMENT_STAGE_OPTIONS,
} from '../../data/jobsData.js'

function ChipSection({ title, options, selected, onToggle, search, onSearchChange }) {
  return (
    <Flex direction="column" gap="3">
      <Heading size="4">{title}</Heading>
      {onSearchChange && (
        <TextField.Root size="3" placeholder="Search" value={search} onChange={(e) => onSearchChange(e.target.value)}>
          <TextField.Slot>
            <MagnifyingGlassIcon />
          </TextField.Slot>
        </TextField.Root>
      )}
      <Flex gap="2" wrap="wrap">
        {options.map((o) => (
          <Chip key={o} label={o} selected={selected.includes(o)} onClick={() => onToggle(o)} />
        ))}
      </Flex>
    </Flex>
  )
}

export default function JobPreferencesScreen({ profile, setProfile }) {
  const navigate = useNavigate()
  const existing = profile?.jobPreferences || {}
  const [resumeFileName, setResumeFileName] = useState('Priya_R6_Resume.pdf')
  const resumeInputRef = useRef(null)

  const [role, setRole] = useState(existing.role || '')
  const [location, setLocation] = useState(existing.location || 'Bengaluru, India')
  const [salaryMin, setSalaryMin] = useState(existing.salaryMin ?? 20)
  const [salaryMax, setSalaryMax] = useState(existing.salaryMax ?? 25)
  const [jobType, setJobType] = useState(existing.jobType || ['Full Time'])
  const [workPreference, setWorkPreference] = useState(existing.workPreference || ['On Site'])
  const [skillSearch, setSkillSearch] = useState('')
  const [skills, setSkills] = useState(existing.skills || ['UI/UX Design', 'Interaction Design'])
  const [markets, setMarkets] = useState(existing.markets || [])
  const [experience, setExperience] = useState(existing.experience || [])
  const [companySize, setCompanySize] = useState(existing.companySize || [])
  const [investmentStage, setInvestmentStage] = useState(existing.investmentStage || [])
  const [remoteCultureOnly, setRemoteCultureOnly] = useState(existing.remoteCultureOnly ?? true)
  const [responsivenessOnly, setResponsivenessOnly] = useState(existing.responsivenessOnly ?? true)

  const toggle = (arr, setArr) => (value) => setArr(arr.includes(value) ? arr.filter((v) => v !== value) : [...arr, value])

  const visibleSkills = SKILL_OPTIONS.filter((s) => s.toLowerCase().includes(skillSearch.toLowerCase()))

  const handleUpdate = () => {
    setProfile?.((p) => ({
      ...p,
      jobPreferences: {
        role: role.trim() || 'Any role',
        location,
        salaryMin,
        salaryMax,
        jobType,
        workPreference,
        skills,
        markets,
        experience,
        companySize,
        investmentStage,
        remoteCultureOnly,
        responsivenessOnly,
      },
    }))
    navigate(-1)
  }

  return (
    <PhoneShell>
      <Flex direction="column" pb="6">
        <Flex align="center" gap="3" px="5" py="3" flexShrink="0">
          <IconButton variant="ghost" color="gray" onClick={() => navigate(-1)} aria-label="Back">
            <ArrowLeftIcon width="20" height="20" />
          </IconButton>
          <Heading size="5">Job Preferences</Heading>
        </Flex>

        <Flex direction="column" px="5" gap="6">
          <Flex direction="column" gap="3">
            <Heading size="4">Upload Resume</Heading>
            <Flex align="center" justify="between" style={{ border: '1px solid var(--gray-5)', borderRadius: 'var(--radius-3)', padding: 12 }}>
              <Flex align="center" gap="2" style={{ minWidth: 0 }}>
                <FileTextIcon width="18" height="18" style={{ color: 'var(--accent-9)', flexShrink: 0 }} />
                <Text size="2" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{resumeFileName}</Text>
              </Flex>
              <Text
                size="2"
                color="accent"
                weight="medium"
                className="tap-target"
                style={{ flexShrink: 0 }}
                onClick={() => resumeInputRef.current?.click()}
              >
                Upload from device
              </Text>
              <input
                ref={resumeInputRef}
                type="file"
                accept=".pdf,.doc,.docx"
                style={{ display: 'none' }}
                onChange={(e) => {
                  const file = e.target.files?.[0]
                  if (file) setResumeFileName(file.name)
                }}
              />
            </Flex>
          </Flex>

          <Flex direction="column" gap="2">
            <Text size="2" weight="bold">
              Job Role
            </Text>
            <TextField.Root size="3" value={role} onChange={(e) => setRole(e.target.value)} placeholder="e.g. Product Designer" aria-label="Job Role" />
          </Flex>

          <Flex direction="column" gap="2">
            <Text size="2" weight="bold">
              Location
            </Text>
            <TextField.Root size="3" value={location} onChange={(e) => setLocation(e.target.value)} placeholder="City, Country" aria-label="Location" />
          </Flex>

          <Flex direction="column" gap="2">
            <Text size="2" weight="bold">
              Salary (LPA)
            </Text>
            <Flex align="center" gap="3">
              <TextField.Root size="3" type="number" value={salaryMin} onChange={(e) => setSalaryMin(e.target.value)} aria-label="Minimum salary (LPA)" style={{ flex: 1 }}>
                <TextField.Slot>₹</TextField.Slot>
              </TextField.Root>
              <Text color="gray">—</Text>
              <TextField.Root size="3" type="number" value={salaryMax} onChange={(e) => setSalaryMax(e.target.value)} aria-label="Maximum salary (LPA)" style={{ flex: 1 }}>
                <TextField.Slot>₹</TextField.Slot>
              </TextField.Root>
            </Flex>
          </Flex>

          <ChipSection title="Job Type" options={JOB_TYPE_OPTIONS} selected={jobType} onToggle={toggle(jobType, setJobType)} />
          <ChipSection title="Work Preference" options={WORK_PREFERENCE_OPTIONS} selected={workPreference} onToggle={toggle(workPreference, setWorkPreference)} />
          <ChipSection
            title="Skills"
            options={visibleSkills}
            selected={skills}
            onToggle={toggle(skills, setSkills)}
            search={skillSearch}
            onSearchChange={setSkillSearch}
          />
          <ChipSection title="Markets" options={MARKET_OPTIONS} selected={markets} onToggle={toggle(markets, setMarkets)} />
          <ChipSection title="Experience" options={EXPERIENCE_OPTIONS} selected={experience} onToggle={toggle(experience, setExperience)} />
          <ChipSection title="Company Size (employees)" options={COMPANY_SIZE_OPTIONS} selected={companySize} onToggle={toggle(companySize, setCompanySize)} />
          <ChipSection title="Investment Stage" options={INVESTMENT_STAGE_OPTIONS} selected={investmentStage} onToggle={toggle(investmentStage, setInvestmentStage)} />

          <Flex direction="column" gap="3">
            <Heading size="4">Remote Culture</Heading>
            <Flex align="center" gap="2" asChild>
              <label>
                <Checkbox checked={remoteCultureOnly} onCheckedChange={(v) => setRemoteCultureOnly(!!v)} />
                <Text size="2">Only show jobs at companies that are mostly or fully remote</Text>
              </label>
            </Flex>
          </Flex>

          <Flex direction="column" gap="3">
            <Heading size="4">Responsiveness</Heading>
            <Flex align="center" gap="2" asChild>
              <label>
                <Checkbox checked={responsivenessOnly} onCheckedChange={(v) => setResponsivenessOnly(!!v)} />
                <Text size="2">Only show jobs at companies that are highly responsive to incoming applications</Text>
              </label>
            </Flex>
          </Flex>

          <Button size="3" mt="2" onClick={handleUpdate}>
            Update
          </Button>
        </Flex>
      </Flex>
    </PhoneShell>
  )
}
