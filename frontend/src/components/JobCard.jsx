import { Flex, Text, Box, Button } from '@radix-ui/themes'
import { BookmarkIcon } from '@radix-ui/react-icons'
import Chip from './Chip.jsx'

// A job listing card: company header (logo, name, tagline, size, tags)
// with a nested box for the specific role (title, meta line, status,
// posted date, Save/View Job actions).
export default function JobCard({ job, saved, onToggleSave, onOpen }) {
  const { company } = job
  return (
    <Flex direction="column" gap="3" py="4" style={{ borderBottom: '1px solid var(--gray-4)' }}>
      <Flex align="center" gap="3">
        <Box style={{ width: 56, height: 56, borderRadius: 'var(--radius-3)', background: company.logo, flexShrink: 0 }} />
        <Box style={{ minWidth: 0 }}>
          <Text size="4" weight="bold" style={{ display: 'block' }}>
            {company.name}
          </Text>
          <Text size="2" color="gray" style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {company.tagline}
          </Text>
          <Text size="1" color="gray">
            {company.sizeLabel}
          </Text>
        </Box>
      </Flex>

      <Flex gap="2" wrap="wrap">
        {company.tags.map((t) => (
          <Chip key={t} label={t} selected={false} />
        ))}
      </Flex>

      <Box
        className="tap-target"
        onClick={onOpen}
        style={{ border: '1px solid var(--gray-5)', borderRadius: 'var(--radius-4)', padding: 16 }}
      >
        <Flex direction="column" gap="2">
          <Text size="4" weight="bold">
            {job.title}
          </Text>
          <Text size="2" color="gray">
            {job.location} &nbsp;•&nbsp; {job.workMode} &nbsp;•&nbsp; {job.salary}
          </Text>
          <Text size="1" weight="bold" style={{ color: job.statusColor === 'amber' ? 'var(--amber-11)' : 'var(--jade-11)' }}>
            {job.statusLabel}
          </Text>
          <Text size="1" color="gray">
            {job.postedLabel}
          </Text>
          <Flex align="center" gap="3" mt="2">
            <Button
              size="3"
              variant="soft"
              color="gray"
              style={{ flex: 1 }}
              onClick={(e) => {
                e.stopPropagation()
                onToggleSave()
              }}
            >
              <BookmarkIcon style={{ color: saved ? 'var(--accent-9)' : undefined }} /> {saved ? 'Saved' : 'Save'}
            </Button>
            <Button
              size="3"
              style={{ flex: 1, background: 'var(--gray-12)' }}
              onClick={(e) => {
                e.stopPropagation()
                onOpen()
              }}
            >
              View Job
            </Button>
          </Flex>
        </Flex>
      </Box>
    </Flex>
  )
}
