import { Flex, Text, Heading, Box, Badge } from '@radix-ui/themes'
import { GitHubLogoIcon } from '@radix-ui/react-icons'
import Chip from './Chip.jsx'
import AssessmentReport from './AssessmentReport.jsx'

/**
 * The evidence package frozen when the candidate applied: verified works with
 * their report and the GitHub commit they were verified at. Read-only by design.
 * `evidence` is the view model from mapEvidence (services/evidence.js).
 */
export default function EvidencePackage({ evidence, title = 'Verified evidence' }) {
  if (!evidence) return null
  return (
    <Box>
      <Heading as="h2" size="4" mb="1">{title}</Heading>
      <Text size="1" color="gray" style={{ display: 'block', marginBottom: 10 }}>
        Shared {evidence.sharedAt ? new Date(evidence.sharedAt).toLocaleDateString() : ''} when applying. This snapshot cannot be edited.
      </Text>
      {evidence.works.length === 0 && <Text size="2" color="gray">No verified work at the time of applying.</Text>}
      <Flex direction="column" gap="3">
        {evidence.works.map((w) => (
          <Box key={w.postId} style={{ border: '1px solid var(--gray-5)', borderRadius: 'var(--radius-3)', padding: 12 }}>
            <Flex align="center" justify="between" gap="2">
              <Text size="2" weight="bold">{w.title}</Text>
              {w.confidence != null && <Badge color="green" variant="soft">Verified · {w.confidence}</Badge>}
            </Flex>
            {w.summary && <Text size="1" color="gray" style={{ display: 'block', marginTop: 4 }}>{w.summary}</Text>}
            {w.repo && (
              <Flex align="center" gap="1" mt="2" asChild>
                <a href={w.commitUrl} target="_blank" rel="noreferrer" style={{ color: 'var(--accent-11)' }}>
                  <GitHubLogoIcon /> <Text size="1">{w.repo} @ {w.shortSha}</Text>
                </a>
              </Flex>
            )}
            {w.workScore != null && <Text size="1" color="gray" style={{ display: 'block', marginTop: 4 }}>Work score {w.workScore}</Text>}
            {w.skills.length > 0 && (
              <Flex gap="1" wrap="wrap" mt="2">{w.skills.map((s) => <Chip key={s} label={s} selected={false} />)}</Flex>
            )}
            {w.strong.length > 0 && <Text size="1" color="green" style={{ display: 'block', marginTop: 6 }}>+ {w.strong.join(' · ')}</Text>}
            {w.weak.length > 0 && <Text size="1" color="gray" style={{ display: 'block', marginTop: 2 }}>− {w.weak.join(' · ')}</Text>}
            {w.assessment && <Box mt="3"><AssessmentReport report={w.assessment} detailed /></Box>}
          </Box>
        ))}
      </Flex>
    </Box>
  )
}
