import { Linking, Pressable } from 'react-native'
import { Box, Text, Badge, Tag } from '../../ui'
import { toCompanyWording, type EvidenceWorkVM } from '../../services/evidence'
import AssessmentReport from './AssessmentReport'

/** Mirrors VERIFIED_THRESHOLD in services/api/src/domain/verification/constants.ts. */
const VERIFIED_PASS_MARK = 60

type Evidence = { sharedAt: string | null; sha256: string | null; works: EvidenceWorkVM[] } | null

function verdict(w: EvidenceWorkVM): { label: string; color: 'success' | 'warning' | 'neutral' } {
  if (w.confidence == null) return { label: 'Not verified', color: 'neutral' }
  if (w.confidence < VERIFIED_PASS_MARK) return { label: `Not verified · ${w.confidence}/100`, color: 'neutral' }
  if (w.concerns.length > 0) return { label: `Verified, with concerns · ${w.confidence}/100`, color: 'warning' }
  return { label: `Verified · ${w.confidence}/100`, color: 'success' }
}

function WorkEvidence({ w, say }: { w: EvidenceWorkVM; say: (text: string) => string }) {
  const v = verdict(w)
  return (
    <Box borderWidth={1} borderRadius={3} padding={3} gap={1} style={{ borderColor: 'rgba(0,0,0,0.1)' }}>
      <Box flexDirection="row" alignItems="center" justifyContent="space-between" gap={2} flexWrap="wrap">
        <Text variant="bodyStrong" style={{ flex: 1 }}>{w.title}</Text>
        <Badge color={v.color}>{v.label}</Badge>
      </Box>
      {w.verifiedAt ? (
        <Text variant="caption" color="textMuted">{w.confidence != null && w.confidence >= VERIFIED_PASS_MARK ? 'Verified' : 'Checked'} on {new Date(w.verifiedAt).toLocaleDateString()}</Text>
      ) : null}
      {w.summary ? <Text variant="caption" color="textMuted">{w.summary}</Text> : null}
      {w.repo && w.commitUrl ? (
        <Pressable
          accessibilityRole="link"
          accessibilityLabel={`Open ${w.repo} at commit ${w.shortSha} on GitHub`}
          hitSlop={{ top: 12, bottom: 12 }}
          onPress={() => Linking.openURL(w.commitUrl as string)}
        >
          <Text variant="caption" color="accentText">{w.repo} @ {w.shortSha} ↗</Text>
        </Pressable>
      ) : null}
      {w.workScore != null ? <Text variant="caption" color="textMuted">Work score {w.workScore}/100</Text> : null}
      {w.concerns.length > 0 ? <Text variant="caption" color="dangerText">! {w.concerns.map(say).join(' · ')}</Text> : null}
      {w.skills.length > 0 ? (
        <Box flexDirection="row" flexWrap="wrap" gap={1} marginTop={1}>
          {w.skills.map((s) => (
            <Tag key={s} size="sm" selected={false}>{s}</Tag>
          ))}
        </Box>
      ) : null}
      {w.strong.length > 0 ? <Text variant="caption" color="successText">+ {w.strong.map(say).join(' · ')}</Text> : null}
      {w.weak.length > 0 ? <Text variant="caption" color="textMuted">− {w.weak.map(say).join(' · ')}</Text> : null}
      {w.assessment ? (
        <Box marginTop={3}>
          <AssessmentReport report={w.assessment} detailed />
        </Box>
      ) : null}
    </Box>
  )
}

/**
 * The evidence package frozen when the candidate applied: works with their
 * verification report and the GitHub commit they were verified at. Read-only.
 * `evidence` is the view model from mapEvidence. `viewer` 'company' (default)
 * rewords the signals in the third person. Port of
 * apps/web/src/components/EvidencePackage.jsx.
 */
export default function EvidencePackage({
  evidence,
  title = 'Shared evidence',
  viewer = 'company',
}: {
  evidence: Evidence
  title?: string
  viewer?: 'company' | 'candidate'
}) {
  const say = viewer === 'company' ? toCompanyWording : (text: string) => text
  if (!evidence) {
    return (
      <Box gap={1}>
        <Text variant="title">{title}</Text>
        <Text variant="body" color="textMuted">
          No evidence package: this application was made before evidence sharing existed.
        </Text>
      </Box>
    )
  }
  return (
    <Box gap={2}>
      <Text variant="title">{title}</Text>
      <Text variant="caption" color="textMuted">
        {evidence.sharedAt
          ? `Shared ${new Date(evidence.sharedAt).toLocaleDateString()} when applying.`
          : 'Shared when applying.'}{' '}
        This snapshot cannot be edited.
      </Text>
      <Text variant="caption" color="textMuted">
        Verification score: how sure the check is that the candidate built this work, 0 to 100; {VERIFIED_PASS_MARK} or
        more counts as verified. Work score: depth and quality signals found in the work, 0 to 100. AI checks support,
        never replace, a human review.
      </Text>
      {evidence.works.length === 0 ? (
        <Text variant="body" color="textMuted">No work was shared when applying.</Text>
      ) : null}
      <Box gap={3}>
        {evidence.works.map((w) => (
          <WorkEvidence key={w.postId} w={w} say={say} />
        ))}
      </Box>
    </Box>
  )
}
