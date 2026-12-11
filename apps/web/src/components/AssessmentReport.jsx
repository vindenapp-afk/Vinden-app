import { Flex, Text, Heading, Box, Badge } from '@radix-ui/themes'
import { ROLE_FAMILY_LABELS, dimensionScoreLabel, ownershipBandLabel } from '../services/assessment.js'
import { interviewEndLabel } from '../services/interview.js'

function Dimension({ d, detailed }) {
  return (
    <Box py="2" style={{ borderBottom: '1px solid var(--gray-4)' }}>
      <Flex align="center" justify="between" gap="2">
        <Text size="2">{d.label}</Text>
        <Badge color={d.assessed ? 'indigo' : 'gray'} variant="soft">{dimensionScoreLabel(d)}{d.assessed && d.score != null ? '/100' : ''}</Badge>
      </Flex>
      {detailed && d.sources?.length > 0 && (
        <Text size="1" color="gray" style={{ display: 'block' }}>
          {d.sources.map((s) => `${s.source} ${s.score}`).join(' · ')} · confidence {Math.round((d.confidence ?? 0) * 100)}%
        </Text>
      )}
      {ownershipBandLabel(d) && <Text size="1" style={{ display: 'block' }}>{ownershipBandLabel(d)}</Text>}
      {d.limitation && <Text size="1" color="gray" style={{ display: 'block' }}>{d.limitation}</Text>}
      {detailed && d.evidence?.length > 0 && <Text size="1" color="gray" style={{ display: 'block' }}>{d.evidence.join(' · ')}</Text>}
    </Box>
  )
}

/**
 * Assessment report. `detailed` = the company view (sources, evidence,
 * disagreements, interview excerpts); otherwise the candidate's development view.
 */
export default function AssessmentReport({ report, detailed = false }) {
  if (!report) return null
  return (
    <Box>
      <Flex align="center" justify="between" mb="1">
        <Heading as="h3" size="3">Assessment · {ROLE_FAMILY_LABELS[report.roleFamily] ?? report.roleFamily}</Heading>
        {detailed && report.roleFit?.score != null && (
          <Badge color="gray" variant="soft">Self-selected track fit {report.roleFit.score}/100</Badge>
        )}
      </Flex>
      {detailed && (
        <Text size="1" color="gray" style={{ display: 'block' }}>
          AI assessment supports, never replaces, the hiring decision. Scores are 0 to 100 per dimension.
          {report.roleFit && <> The track ({ROLE_FAMILY_LABELS[report.roleFamily] ?? report.roleFamily}) was chosen by the candidate, not matched to your job; its fit covers {Math.round(report.roleFit.coverage * 100)}% of that track&apos;s weights (assessed dimensions only).</>}
        </Text>
      )}
      {interviewEndLabel(report.interview) && (
        <Text size="1" color="gray" style={{ display: 'block', marginTop: 4 }}>Interview: {interviewEndLabel(report.interview)}</Text>
      )}
      {(report.dimensions ?? []).map((d) => <Dimension key={d.key} d={d} detailed={detailed} />)}
      {detailed && report.disagreements?.length > 0 && (
        <Box mt="2">
          {report.disagreements.map((x) => (
            <Text key={x.dimension} size="1" color="amber" style={{ display: 'block' }}>
              Disagreement ({x.dimension.replace(/_/g, ' ')}): repository {x.verification} vs interview {x.interview}. {x.note}
            </Text>
          ))}
        </Box>
      )}
      {report.strengths?.length > 0 && <Text size="1" color="green" style={{ display: 'block', marginTop: 8 }}>Strengths: {report.strengths.join(' · ')}</Text>}
      {report.improvements?.length > 0 && <Text size="1" color="gray" style={{ display: 'block', marginTop: 4 }}>To improve: {report.improvements.join(' · ')}</Text>}
      {report.feedback && <Text size="2" style={{ display: 'block', marginTop: 8 }}>{report.feedback}</Text>}
      {detailed && report.interviewExcerpts?.length > 0 && (
        <Box mt="3">
          <Text size="2" weight="bold">Interview excerpts</Text>
          <Flex direction="column" gap="2" mt="1">
            {report.interviewExcerpts.map((x, i) => (
              <Box key={i}>
                <Text size="1" weight="bold" style={{ display: 'block' }}>{x.question}</Text>
                <Text size="1" color="gray" style={{ display: 'block', whiteSpace: 'pre-wrap' }}>{x.answer}</Text>
              </Box>
            ))}
          </Flex>
        </Box>
      )}
    </Box>
  )
}
