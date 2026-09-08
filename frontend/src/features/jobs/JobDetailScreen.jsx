import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Flex, Text, Heading, Box, IconButton, Button, Separator, Badge, DropdownMenu } from '@radix-ui/themes'
import { ArrowLeftIcon, BookmarkIcon, PlusIcon, CheckIcon, DotsHorizontalIcon, ChatBubbleIcon } from '@radix-ui/react-icons'
import { Flag } from 'lucide-react'
import PhoneShell from '../../components/PhoneShell.jsx'
import Chip from '../../components/Chip.jsx'
import { getJobById } from '../../data/jobsData.js'

export default function JobDetailScreen({ profile, setProfile }) {
  const navigate = useNavigate()
  const { id } = useParams()
  const job = getJobById(id)
  const [connected, setConnected] = useState(false)

  const savedIds = profile?.savedJobIds || []
  const appliedIds = profile?.appliedJobIds || []
  const saved = savedIds.includes(id)
  const applied = appliedIds.includes(id)

  // Both updaters read the previous ids from the updater's own `p` rather
  // than the outer `savedIds`/`appliedIds` (which are only for rendering) —
  // that's what keeps two toggles that land in the same React batch from
  // clobbering each other instead of both applying.
  const toggleSave = () => {
    setProfile?.((p) => {
      const ids = p?.savedJobIds || []
      return { ...p, savedJobIds: ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id] }
    })
  }
  const apply = () => {
    setProfile?.((p) => {
      const ids = p?.appliedJobIds || []
      return ids.includes(id) ? p : { ...p, appliedJobIds: [...ids, id] }
    })
  }

  if (!job) {
    return (
      <PhoneShell>
        <Flex direction="column" align="center" justify="center" style={{ flex: 1 }} gap="3">
          <Text color="gray">Job not found.</Text>
          <Button onClick={() => navigate('/jobs')}>Back to Jobs</Button>
        </Flex>
      </PhoneShell>
    )
  }

  return (
    <PhoneShell>
      <Flex direction="column" pb="6">
        <Flex align="center" justify="between" px="5" py="3" flexShrink="0">
          <IconButton variant="ghost" color="gray" onClick={() => navigate(-1)} aria-label="Back">
            <ArrowLeftIcon width="20" height="20" />
          </IconButton>
          <Heading size="4" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flex: 1, textAlign: 'center' }}>
            {job.title}
          </Heading>
          <IconButton variant="ghost" color="gray" onClick={toggleSave} aria-label="Save">
            <BookmarkIcon width="18" height="18" style={{ color: saved ? 'var(--accent-9)' : undefined }} />
          </IconButton>
        </Flex>

        <Flex direction="column" px="5" gap="5">
          <Flex
            align="center"
            gap="3"
            className="tap-target"
            onClick={() => job.company.id && navigate(`/company/${job.company.id}`)}
          >
            <Box style={{ width: 64, height: 64, borderRadius: 'var(--radius-3)', background: job.company.logo, flexShrink: 0 }} />
            <Box>
              <Text size="5" weight="bold" style={{ display: 'block' }}>
                {job.company.name}
              </Text>
              <Text size="2" color="gray" style={{ display: 'block' }}>
                {job.company.tagline}
              </Text>
              <Text size="1" color="gray">
                {job.company.sizeLabel}
              </Text>
            </Box>
          </Flex>

          <Flex direction="column" gap="2">
            <Heading size="6">{job.title}</Heading>
            <Text size="2" color="gray">
              {job.workMode === 'Remote' ? 'Full-time' : job.workMode} &nbsp;•&nbsp; {job.workMode} &nbsp;•&nbsp; {job.salary}
            </Text>
            <Text size="1" weight="bold" style={{ color: job.statusColor === 'amber' ? 'var(--amber-11)' : 'var(--jade-11)' }}>
              {job.statusLabel}
            </Text>
            <Text size="1" color="gray">
              {job.postedLabel}
            </Text>
          </Flex>

          <Flex direction="column" style={{ border: '1px solid var(--gray-5)', borderRadius: 'var(--radius-4)', padding: 16 }}>
            {[
              ['Location', job.location],
              ['Work Mode', job.workMode],
              ['Visa Sponsorship', job.visaSponsorship],
            ].map(([label, value], i, arr) => (
              <Box key={label}>
                <Flex align="center" justify="between" py="3">
                  <Text size="2" color="gray">
                    {label}
                  </Text>
                  <Text size="2" weight="medium">
                    {value}
                  </Text>
                </Flex>
                {i < arr.length - 1 && <Separator size="4" />}
              </Box>
            ))}
          </Flex>

          <Flex direction="column" gap="3">
            <Heading size="4">Skills</Heading>
            <Flex gap="2" wrap="wrap">
              {job.skills.map((s) => (
                <Chip key={s} label={s} selected={false} />
              ))}
            </Flex>
          </Flex>

          <Flex direction="column" gap="3">
            <Heading size="4">Hiring Contact</Heading>
            <Flex align="center" justify="between">
              <Flex align="center" gap="2">
                <Box style={{ width: 40, height: 40, borderRadius: '50%', background: job.hiringContact.avatarColor, flexShrink: 0 }} />
                <Box>
                  <Text size="2" weight="bold" style={{ display: 'block' }}>
                    {job.hiringContact.name}
                  </Text>
                  <Text size="1" color="gray">
                    {job.hiringContact.role}
                  </Text>
                </Box>
              </Flex>
              <Flex align="center" gap="2">
                <IconButton
                  variant={connected ? 'soft' : 'solid'}
                  color={connected ? 'gray' : undefined}
                  radius="full"
                  onClick={() => setConnected((c) => !c)}
                  aria-label={connected ? 'Connected' : 'Connect'}
                >
                  {connected ? <CheckIcon /> : <PlusIcon />}
                </IconButton>
                <DropdownMenu.Root>
                  <DropdownMenu.Trigger>
                    <IconButton variant="ghost" color="gray" aria-label="More">
                      <DotsHorizontalIcon />
                    </IconButton>
                  </DropdownMenu.Trigger>
                  <DropdownMenu.Content align="end">
                    <DropdownMenu.Item>
                      <ChatBubbleIcon /> Message
                    </DropdownMenu.Item>
                    <DropdownMenu.Separator />
                    <DropdownMenu.Item color="red">
                      <Flag size={14} /> Report
                    </DropdownMenu.Item>
                  </DropdownMenu.Content>
                </DropdownMenu.Root>
              </Flex>
            </Flex>
          </Flex>

          <Flex direction="column" gap="4">
            <Heading size="4">About The Job</Heading>
            {job.aboutSections.map((s) => (
              <Flex key={s.heading} direction="column" gap="1">
                <Text size="3" weight="bold">
                  {s.heading}
                </Text>
                <Text size="2" color="gray">
                  {s.body}
                </Text>
                {s.link && (
                  <Text size="2" style={{ color: 'var(--accent-9)' }}>
                    {s.link}
                  </Text>
                )}
              </Flex>
            ))}
          </Flex>

          <Flex direction="column" gap="2">
            <Heading size="4">Key Responsibilities</Heading>
            {job.responsibilities.map((r) => (
              <Flex key={r} gap="2" align="start">
                <Text size="2" color="gray">
                  •
                </Text>
                <Text size="2" color="gray">
                  {r}
                </Text>
              </Flex>
            ))}
          </Flex>

          <Flex direction="column" gap="2">
            <Heading size="4">Requirements</Heading>
            {job.requirements.map((r) => (
              <Flex key={r} gap="2" align="start">
                <Text size="2" color="gray">
                  •
                </Text>
                <Text size="2" color="gray">
                  {r}
                </Text>
              </Flex>
            ))}
            {job.requirementsNote && (
              <Text size="2" color="gray" style={{ fontStyle: 'italic', marginTop: 4 }}>
                {job.requirementsNote}
              </Text>
            )}
          </Flex>

          <Flex direction="column" gap="2">
            <Heading size="4">What We Offer</Heading>
            {job.whatWeOffer.map((r) => (
              <Flex key={r} gap="2" align="start">
                <Text size="2" color="gray">
                  •
                </Text>
                <Text size="2" color="gray">
                  {r}
                </Text>
              </Flex>
            ))}
          </Flex>

          <Flex align="center" gap="3" mt="2">
            <Button size="3" variant="soft" color="gray" style={{ flex: 1 }} onClick={toggleSave}>
              <BookmarkIcon style={{ color: saved ? 'var(--accent-9)' : undefined }} /> {saved ? 'Saved' : 'Save'}
            </Button>
            {applied ? (
              <Badge size="3" color="green" variant="soft" style={{ flex: 1, justifyContent: 'center', padding: '10px 0' }}>
                Applied
              </Badge>
            ) : (
              <Button size="3" style={{ flex: 1, background: 'var(--gray-12)' }} onClick={apply}>
                Apply
              </Button>
            )}
          </Flex>
        </Flex>
      </Flex>
    </PhoneShell>
  )
}
