import { useState } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import { Flex, Text, Heading, IconButton, TextField, TextArea, Button, Box } from '@radix-ui/themes'
import { Cross2Icon, MagnifyingGlassIcon, CheckIcon } from '@radix-ui/react-icons'
import PhoneShell from '../../components/PhoneShell.jsx'
import Chip from '../../components/Chip.jsx'
import { getCompanyById } from '../../data/companiesData.js'
import { JOB_TYPE_OPTIONS, WORK_PREFERENCE_OPTIONS, SKILL_OPTIONS } from '../../data/jobsData.js'
import { VISA_SPONSORSHIP_OPTIONS, LOCATION_OPTIONS, APPLICANTS } from '../../data/companyDashboardData.js'

const HIRING_CONTACTS = [
  { id: 'me', name: 'Arjun Verma (Me)', role: 'Founder at Terra Solutions', avatarColor: '#0A75A6' },
  ...APPLICANTS.filter((a) => a.id !== 'arjun-verma').slice(0, 2),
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

// Figma's "New Job" — one comprehensive posting form (no multi-step
// wizard in the design) reached from the Job Panel's "+" button, or with
// a jobId in router state when editing an existing draft.
export default function NewJobScreen({ jobs, setJobs }) {
  const navigate = useNavigate()
  const { id: companyId } = useParams()
  const location = useLocation()
  const editingJobId = location.state?.jobId
  const existing = editingJobId ? jobs.find((j) => j.id === editingJobId) : null
  const company = getCompanyById(companyId)

  const [role, setRole] = useState(existing?.title || '')
  const [employmentType, setEmploymentType] = useState(JOB_TYPE_OPTIONS[0])
  const [workMode, setWorkMode] = useState(existing?.workMode || WORK_PREFERENCE_OPTIONS[0])
  const [jobLocation, setJobLocation] = useState(existing?.location || LOCATION_OPTIONS[0])
  const [salaryMin, setSalaryMin] = useState(20)
  const [salaryMax, setSalaryMax] = useState(25)
  const [visa, setVisa] = useState(VISA_SPONSORSHIP_OPTIONS[1])
  const [skillSearch, setSkillSearch] = useState('')
  const [skills, setSkills] = useState(['UI/UX Design', 'Interaction Design'])
  const [contactSearch, setContactSearch] = useState('')
  const [hiringContactId, setHiringContactId] = useState('me')
  const [aboutJob, setAboutJob] = useState('')

  const toggleSkill = (s) => setSkills((prev) => (prev.includes(s) ? prev.filter((x) => x !== s) : [...prev, s]))
  const visibleSkills = SKILL_OPTIONS.filter((s) => s.toLowerCase().includes(skillSearch.toLowerCase()))
  const visibleContacts = HIRING_CONTACTS.filter((c) => c.name.toLowerCase().includes(contactSearch.toLowerCase()))

  const handlePost = () => {
    const entry = {
      id: existing?.id || `new-job-${Date.now()}`,
      title: role.trim() || 'Untitled Role',
      location: jobLocation,
      workMode,
      salary: `${salaryMin}LPA - ${salaryMax}LPA`,
      status: 'active',
      statusLabel: 'HIRING URGENTLY',
      postedLabel: 'POSTED JUST NOW',
      applicantIds: existing?.applicantIds || [],
      shortlistedIds: existing?.shortlistedIds || [],
      rejectedIds: existing?.rejectedIds || [],
      interviewIds: existing?.interviewIds || [],
    }
    setJobs((prev) => (existing ? prev.map((j) => (j.id === existing.id ? entry : j)) : [entry, ...prev]))
    navigate(`/company/${companyId}/dashboard`)
  }

  return (
    <PhoneShell>
      <Flex direction="column" pb="6">
        <Flex align="center" justify="between" px="5" py="3" flexShrink="0">
          <IconButton variant="ghost" color="gray" onClick={() => navigate(-1)} aria-label="Close">
            <Cross2Icon width="18" height="18" />
          </IconButton>
          <Heading size="5">{existing ? 'Edit Job' : 'New Job'}</Heading>
          <Button size="1" variant="soft" onClick={handlePost}>Post</Button>
        </Flex>

        {company && (
          <Flex align="center" gap="3" px="5" pb="4">
            <Box style={{ width: 40, height: 40, borderRadius: 'var(--radius-3)', background: company.logo, flexShrink: 0 }} />
            <Box>
              <Text size="3" weight="bold" style={{ display: 'block' }}>{company.name}</Text>
              <Text size="1" color="gray">{company.tagline}</Text>
            </Box>
          </Flex>
        )}

        <Flex direction="column" px="5" gap="5">
          <Flex direction="column" gap="2">
            <Text size="2" weight="bold">Job Role</Text>
            <TextField.Root size="3" value={role} onChange={(e) => setRole(e.target.value)} placeholder="e.g. Product Designer" aria-label="Job Role" />
          </Flex>

          <SingleChipRow title="Employment Type" options={JOB_TYPE_OPTIONS} value={employmentType} onChange={setEmploymentType} />
          <SingleChipRow title="Work Mode" options={WORK_PREFERENCE_OPTIONS} value={workMode} onChange={setWorkMode} />
          <SingleChipRow title="Location" options={LOCATION_OPTIONS} value={jobLocation} onChange={setJobLocation} />

          <Flex direction="column" gap="2">
            <Text size="2" weight="bold">Salary Range (LPA)</Text>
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

          <SingleChipRow title="Visa Sponsorship" options={VISA_SPONSORSHIP_OPTIONS} value={visa} onChange={setVisa} />

          <Flex direction="column" gap="3">
            <Text size="2" weight="bold">Skills</Text>
            <TextField.Root size="3" placeholder="Search" aria-label="Search skills" value={skillSearch} onChange={(e) => setSkillSearch(e.target.value)}>
              <TextField.Slot>
                <MagnifyingGlassIcon />
              </TextField.Slot>
            </TextField.Root>
            <Flex gap="2" wrap="wrap">
              {visibleSkills.map((s) => (
                <Chip key={s} label={s} selected={skills.includes(s)} onClick={() => toggleSkill(s)} />
              ))}
            </Flex>
          </Flex>

          <Flex direction="column" gap="3">
            <Text size="2" weight="bold">Hiring Contact</Text>
            <TextField.Root size="3" placeholder="Search" aria-label="Search hiring contacts" value={contactSearch} onChange={(e) => setContactSearch(e.target.value)}>
              <TextField.Slot>
                <MagnifyingGlassIcon />
              </TextField.Slot>
            </TextField.Root>
            <Flex direction="column">
              {visibleContacts.map((c) => (
                <Flex key={c.id} align="center" justify="between" py="2" className="tap-target" onClick={() => setHiringContactId(c.id)}>
                  <Flex align="center" gap="3">
                    <Flex align="center" justify="center" style={{ width: 32, height: 32, borderRadius: '50%', background: c.avatarColor, flexShrink: 0 }}>
                      <Text size="1" weight="bold" style={{ color: 'white' }}>
                        {c.name.split(' ').map((p) => p[0]).join('').slice(0, 2)}
                      </Text>
                    </Flex>
                    <Box>
                      <Text size="2" weight="medium" style={{ display: 'block' }}>{c.name}</Text>
                      <Text size="1" color="gray">{c.role}</Text>
                    </Box>
                  </Flex>
                  {hiringContactId === c.id && <CheckIcon style={{ color: 'var(--accent-9)' }} />}
                </Flex>
              ))}
            </Flex>
          </Flex>

          <Flex direction="column" gap="2">
            <Text size="2" weight="bold">About The Job</Text>
            <TextArea
              size="3"
              rows={4}
              value={aboutJob}
              maxLength={100}
              onChange={(e) => setAboutJob(e.target.value)}
              placeholder="Max 100 characters"
              aria-label="About The Job"
            />
          </Flex>

          <Button size="3" mt="2" onClick={handlePost}>{existing ? 'Save Changes' : 'Post Job'}</Button>
        </Flex>
      </Flex>
    </PhoneShell>
  )
}
