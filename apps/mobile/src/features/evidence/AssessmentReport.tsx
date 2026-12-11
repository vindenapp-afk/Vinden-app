import { Box, Text, Badge } from '../../ui'
import { ROLE_FAMILY_LABELS, dimensionScoreLabel, ownershipBandLabel } from '../../services/assessment'
import { interviewEndLabel } from '../../services/interview'

function Dimension({ d, detailed }: { d: any; detailed: boolean }) {
  const scored = d.assessed && d.score != null
  return (
    <Box paddingVertical={2} borderBottomWidth={1} style={{ borderColor: 'rgba(0,0,0,0.06)' }} gap={1}>
      <Box flexDirection="row" alignItems="center" justifyContent="space-between" gap={2}>
        <Text variant="body" style={{ flex: 1 }}>{d.label}</Text>
        <Badge color={d.assessed ? 'accent' : 'neutral'}>{dimensionScoreLabel(d) + (scored ? '/100' : '')}</Badge>
      </Box>
      {detailed && d.sources?.length > 0 ? (
        <Text variant="caption" color="textMuted">
          {d.sources.map((s: any) => `${s.source} ${s.score}`).join(' · ')} · confidence {Math.round((d.confidence ?? 0) * 100)}%
        </Text>
      ) : null}
      {ownershipBandLabel(d) ? <Text variant="caption">{ownershipBandLabel(d)}</Text> : null}
      {d.limitation ? <Text variant="caption" color="textMuted">{d.limitation}</Text> : null}
      {detailed && d.evidence?.length > 0 ? (
        <Text variant="caption" color="textMuted">{d.evidence.join(' · ')}</Text>
      ) : null}
    </Box>
  )
}

/**
 * Assessment report. `detailed` = the company view (sources, evidence,
 * disagreements, interview excerpts); otherwise the candidate's development view.
 * Port of apps/web/src/components/AssessmentReport.jsx.
 */
export default function AssessmentReport({ report, detailed = false }: { report: any; detailed?: boolean }) {
  if (!report) return null
  const track = ROLE_FAMILY_LABELS[report.roleFamily] ?? report.roleFamily
  return (
    <Box gap={1}>
      <Box flexDirection="row" alignItems="center" justifyContent="space-between" gap={2} flexWrap="wrap">
        <Text variant="title">Assessment · {track}</Text>
        {detailed && report.roleFit?.score != null ? (
          <Badge color="neutral">{`Self-selected track fit ${report.roleFit.score}/100`}</Badge>
        ) : null}
      </Box>
      {detailed ? (
        <Text variant="caption" color="textMuted">
          AI assessment supports, never replaces, the hiring decision. Scores are 0 to 100 per dimension.
          {report.roleFit
            ? ` The track (${track}) was chosen by the candidate, not matched to your job; its fit covers ${Math.round(
                report.roleFit.coverage * 100,
              )}% of that track's weights (assessed dimensions only).`
            : ''}
        </Text>
      ) : null}
      {interviewEndLabel(report.interview) ? (
        <Text variant="caption" color="textMuted">Interview: {interviewEndLabel(report.interview)}</Text>
      ) : null}
      {(report.dimensions ?? []).map((d: any) => (
        <Dimension key={d.key} d={d} detailed={detailed} />
      ))}
      {detailed && report.disagreements?.length > 0 ? (
        <Box gap={1} marginTop={2}>
          {report.disagreements.map((x: any) => (
            <Text key={x.dimension} variant="caption" color="warningText">
              Disagreement ({String(x.dimension).replace(/_/g, ' ')}): repository {x.verification} vs interview {x.interview}. {x.note}
            </Text>
          ))}
        </Box>
      ) : null}
      {report.strengths?.length > 0 ? (
        <Text variant="caption" color="successText" style={{ marginTop: 8 }}>
          Strengths: {report.strengths.join(' · ')}
        </Text>
      ) : null}
      {report.improvements?.length > 0 ? (
        <Text variant="caption" color="textMuted">To improve: {report.improvements.join(' · ')}</Text>
      ) : null}
      {report.feedback ? <Text variant="body" style={{ marginTop: 8 }}>{report.feedback}</Text> : null}
      {detailed && report.interviewExcerpts?.length > 0 ? (
        <Box gap={2} marginTop={3}>
          <Text variant="bodyStrong">Interview excerpts</Text>
          {report.interviewExcerpts.map((x: any, i: number) => (
            <Box key={i} gap={1}>
              <Text variant="caption" style={{ fontWeight: '600' }}>{x.question}</Text>
              <Text variant="caption" color="textMuted">{x.answer}</Text>
            </Box>
          ))}
        </Box>
      ) : null}
    </Box>
  )
}
