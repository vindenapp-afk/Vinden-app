import { Flex, Text, Heading, Box, Badge } from '@radix-ui/themes'
import { GitHubLogoIcon } from '@radix-ui/react-icons'
import Chip from './Chip.jsx'
import AssessmentReport from './AssessmentReport.jsx'
import { toCompanyWording } from '../services/evidence.js'

/** Mirrors VERIFIED_THRESHOLD in services/api/src/domain/verification/constants.ts. */
const VERIFIED_PASS_MARK = 60

/** Badge for one shared work; below the pass mark it is not verified (same rule as mobile). */
function verificationBadge(w) {
  if (w.confidence == null) return { label: 'Not verified', color: 'gray' }
  if (w.confidence < VERIFIED_PASS_MARK) return { label: `Not verified · ${w.confidence}/100`, color: 'gray' }
  if (w.concerns.length > 0) return { label: `Verified, with concerns · ${w.confidence}/100`, color: 'amber' }
  return { label: `Verified · ${w.confidence}/100`, color: 'green' }
}

/**
 * The evidence package frozen when the candidate applied: the shared works
 * (verified or not) with their report and the GitHub commit they were checked
 * at. Read-only by design. `evidence` is the view model from mapEvidence
 * (services/evidence.js). `viewer` is 'company' (default: signals reworded in
 * the third person) or 'candidate' (their own copy, original wording).
 */
export default function EvidencePackage({ evidence, title = 'Shared evidence', viewer = 'company' }) {
  const say = viewer === 'company' ? toCompanyWording : (t) => t
  if (!evidence) {
    return (
      <Box>
        <Heading as="h2" size="4" mb="1">{title}</Heading>
        <Text size="2" color="gray">No evidence package: this application was made before evidence sharing existed.</Text>
      </Box>
    )
  }
  return (
    <Box>
      <Heading as="h2" size="4" mb="1">{title}</Heading>
      <Text size="1" color="gray" style={{ display: 'block', marginBottom: 6 }}>
        {evidence.sharedAt ? `Shared ${new Date(evidence.sharedAt).toLocaleDateString()} when applying.` : 'Shared when applying.'} This snapshot cannot be edited.
      </Text>
      <Text size="1" color="gray" style={{ display: 'block', marginBottom: 10 }}>
        Verification score: how sure the check is that the candidate built this work, 0 to 100; {VERIFIED_PASS_MARK} or more counts as verified.
        Work score: depth and quality signals found in the work, 0 to 100. AI checks support, never replace, your own review.
      </Text>
      {evidence.works.length === 0 && <Text size="2" color="gray">No work was shared when applying.</Text>}
      <Flex direction="column" gap="3">
        {evidence.works.map((w) => (
          <Box key={w.postId} style={{ border: '1px solid var(--gray-5)', borderRadius: 'var(--radius-3)', padding: 12 }}>
            <Flex align="center" justify="between" gap="2">
              <Text size="2" weight="bold">{w.title}</Text>
              {(() => {
                const badge = verificationBadge(w)
                return <Badge color={badge.color} variant="soft">{badge.label}</Badge>
              })()}
            </Flex>
            {w.verifiedAt && <Text size="1" color="gray" style={{ display: 'block' }}>{w.confidence != null && w.confidence >= VERIFIED_PASS_MARK ? 'Verified' : 'Checked'} on {new Date(w.verifiedAt).toLocaleDateString()}</Text>}
            {w.summary && <Text size="1" color="gray" style={{ display: 'block', marginTop: 4 }}>{w.summary}</Text>}
            {w.repo && (
              <Flex align="center" gap="1" mt="2" asChild>
                <a href={w.commitUrl} target="_blank" rel="noreferrer" style={{ color: 'var(--accent-11)' }}>
                  <GitHubLogoIcon /> <Text size="1">{w.repo} @ {w.shortSha}</Text>
                </a>
              </Flex>
            )}
            {w.workScore != null && <Text size="1" color="gray" style={{ display: 'block', marginTop: 4 }}>Work score {w.workScore}/100</Text>}
            {w.concerns.length > 0 && <Text size="1" color="red" style={{ display: 'block', marginTop: 6 }}>! {w.concerns.map(say).join(' · ')}</Text>}
            {w.skills.length > 0 && (
              <Flex gap="1" wrap="wrap" mt="2">{w.skills.map((s) => <Chip key={s} label={s} selected={false} />)}</Flex>
            )}
            {w.strong.length > 0 && <Text size="1" color="green" style={{ display: 'block', marginTop: 6 }}>+ {w.strong.map(say).join(' · ')}</Text>}
            {w.weak.length > 0 && <Text size="1" color="gray" style={{ display: 'block', marginTop: 2 }}>− {w.weak.map(say).join(' · ')}</Text>}
            {w.assessment && <Box mt="3"><AssessmentReport report={w.assessment} detailed /></Box>}
          </Box>
        ))}
      </Flex>
    </Box>
  )
}
