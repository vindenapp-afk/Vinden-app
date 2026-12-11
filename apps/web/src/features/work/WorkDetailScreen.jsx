import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Flex, Text, Heading, Box, IconButton, Button, Badge } from '@radix-ui/themes'
import { ArrowLeftIcon, BookmarkIcon, BookmarkFilledIcon, ChatBubbleIcon, EyeOpenIcon, CheckCircledIcon, ClockIcon, ExternalLinkIcon, GitHubLogoIcon } from '@radix-ui/react-icons'
import { Handshake } from 'lucide-react'
import PhoneShell from '../../components/PhoneShell.jsx'
import Chip from '../../components/Chip.jsx'
import VouchSheet from '../../components/VouchSheet.jsx'
import QueryBoundary from '../../components/QueryBoundary.jsx'
import { useAuth } from '../../state/AuthProvider.jsx'
import { useWork, useWorkVouches, useWorkActions } from '../../services/works.hooks.js'
import { formatWorkCount } from '../../services/works.js'
import { useVerification, useRequestVerification } from '../../services/verification.hooks.js'
import { verificationStateLabel, isVerificationBusy } from '../../services/verification.js'
import { useInterview } from '../../services/interview.hooks.js'
import { interviewStatusLabel } from '../../services/interview.js'
import { useAssessment } from '../../services/assessment.hooks.js'
import AssessmentReport from '../../components/AssessmentReport.jsx'
import { goBack } from '../../utils/goBack.js'
import { useToast } from '../../state/ToastProvider.jsx'

function VouchList({ id }) {
  const { data } = useWorkVouches(id)
  if (data.vouches.length === 0) {
    return <Text size="2" color="gray">No vouches yet — be the first to back a skill.</Text>
  }
  return (
    <Flex direction="column" gap="3">
      {data.vouches.map((v, i) => {
        const name = [v.voucher?.firstName, v.voucher?.lastName].filter(Boolean).join(' ').trim() || v.voucher?.username || 'Someone'
        return (
          <Flex key={v.id ?? i} align="start" gap="2">
            <Box style={{ width: 28, height: 28, borderRadius: '50%', background: 'var(--gray-5)', flexShrink: 0 }} />
            <Box style={{ minWidth: 0 }}>
              <Text size="2" weight="bold">{name}</Text>
              {v.skill && <Text size="1" color="gray"> vouched <b>{v.skill}</b></Text>}
              {v.note && <Text size="1" color="gray" style={{ display: 'block' }}>“{v.note}”</Text>}
            </Box>
          </Flex>
        )
      })}
    </Flex>
  )
}

function SignalList({ title, items, color }) {
  if (!items?.length) return null
  return (
    <Box mt="2">
      <Text size="1" weight="bold" color={color} style={{ display: 'block' }}>{title}</Text>
      <ul style={{ margin: '4px 0 0', paddingLeft: 18 }}>
        {items.map((s, i) => (
          <li key={s.code ?? s ?? i}><Text size="1" color="gray">{s.message ?? s}</Text></li>
        ))}
      </ul>
    </Box>
  )
}

/**
 * Owner-only verification state. A GitHub submission is verified once at its
 * locked commit: after a finished run there is nothing to request again, so
 * the button only shows when a run can start (never run, or a failed run).
 */
function VerificationPanel({ id, isOwn, submitted }) {
  const { data: report } = useVerification(id, isOwn)
  const request = useRequestVerification(id)
  if (!isOwn) return null

  const busy = isVerificationBusy(report)
  const verified = !!report?.verified
  const final = submitted && (report?.status === 'completed' || report?.status === 'unverifiable')
  const canRequest = !verified && !busy && !final
  return (
    <Box style={{ border: '1px solid var(--gray-5)', borderRadius: 'var(--radius-4)', padding: 14 }}>
      <Flex align="center" justify="between" mb="1">
        <Text size="2" weight="bold">Work verification</Text>
        <Badge color={verified ? 'green' : busy ? 'amber' : 'gray'} variant="soft">
          {verificationStateLabel(report)}
        </Badge>
      </Flex>
      {report?.confidence != null && (
        <Text size="1" color="gray" style={{ display: 'block' }}>
          How sure we are this is your work: {report.confidence}/100 · Work score: {report.workScore ?? '—'}/100
        </Text>
      )}
      {report?.generatedAt && (
        <Text size="1" color="gray" style={{ display: 'block' }}>Checked on {new Date(report.generatedAt).toLocaleDateString()}</Text>
      )}
      <SignalList title="What counted against it" items={report?.concerns} color="red" />
      <SignalList title="Weak spots" items={report?.weakSignals} color="amber" />
      <SignalList title="How to improve" items={report?.improvementSuggestions} />
      {final && !verified && (
        <Text size="1" color="gray" style={{ display: 'block', marginTop: 8 }}>
          This result is final for the submitted commit. To be checked again, publish a newer commit as a new work.
        </Text>
      )}
      {request.error && <Text size="1" color="red" role="alert" style={{ display: 'block', marginTop: 8 }}>{request.error.message}</Text>}
      {(canRequest || busy) && (
        <Button size="2" mt="2" variant="soft" disabled={busy || request.isPending} onClick={() => request.mutate()}>
          {request.isPending || busy ? 'Verifying…' : 'Request verification'}
        </Button>
      )}
    </Box>
  )
}

function OwnAssessment({ id }) {
  const { data: report, isPending, isError, refetch } = useAssessment(id, true, true)
  if (isPending) return <Text size="1" color="gray" role="status" style={{ display: 'block', marginTop: 8 }}>Loading your report…</Text>
  if (isError) {
    return (
      <Flex gap="2" align="center" mt="2">
        <Text size="1" color="red" role="alert">Could not load your report.</Text>
        <Button size="1" variant="soft" onClick={() => refetch()}>Try again</Button>
      </Flex>
    )
  }
  if (!report) return <Text size="1" color="gray" role="status" style={{ display: 'block', marginTop: 8 }}>Your assessment report is being prepared. This updates by itself.</Text>
  return <Box mt="3"><AssessmentReport report={report} /></Box>
}

/**
 * Entry to the one-time AI interview on an own GitHub submission. Before the
 * verification finishes it says when the interview unlocks.
 */
function InterviewEntry({ id, isOwn, submitted }) {
  const navigate = useNavigate()
  const { data: report } = useVerification(id, isOwn)
  const unlocked = report?.status === 'completed'
  const { data: session } = useInterview(id, isOwn && submitted && unlocked)
  if (!isOwn || !submitted) return null
  return (
    <Box id="assessment" style={{ border: '1px solid var(--gray-5)', borderRadius: 'var(--radius-4)', padding: 14 }}>
      <Flex align="center" justify="between" mb="1">
        <Text size="2" weight="bold">AI project interview</Text>
        {unlocked && <Badge color={session?.status === 'completed' ? 'green' : 'gray'} variant="soft">{interviewStatusLabel(session?.status)}</Badge>}
      </Flex>
      <Text size="1" color="gray" style={{ display: 'block' }}>
        A short AI interview about this project. It feeds your assessment report, which companies see when you apply.
      </Text>
      {!unlocked ? (
        <Text size="1" color="gray" style={{ display: 'block', marginTop: 8 }}>
          {report?.status === 'unverifiable' || report?.status === 'failed'
            ? 'Not available: the interview needs a finished verification.'
            : 'Unlocks when verification finishes.'}
        </Text>
      ) : (
        <Button size="2" mt="2" variant="soft" onClick={() => navigate(`/work/${id}/interview`)}>
          {!session ? 'Start interview' : session.status === 'in_progress' ? 'Continue interview' : 'View interview'}
        </Button>
      )}
      {session && session.status !== 'in_progress' && <OwnAssessment id={id} />}
    </Box>
  )
}

/** Status badge for everyone: draft, awaiting verification, or verified. */
function WorkStatusBadge({ id, work }) {
  const { data: report } = useVerification(id, work.status === 'published')
  if (work.status === 'draft') return <Badge color="gray" variant="soft" style={{ alignSelf: 'flex-start' }}>Draft</Badge>
  if (work.awaitingVerification) {
    return (
      <Badge color="amber" variant="soft" style={{ alignSelf: 'flex-start' }}>
        <ClockIcon /> Awaiting verification
      </Badge>
    )
  }
  if (!report?.verified) return null
  return (
    <Badge color="green" variant="soft" style={{ alignSelf: 'flex-start' }}>
      <CheckCircledIcon /> Verified work
    </Badge>
  )
}

function WorkView({ id }) {
  const navigate = useNavigate()
  const { user } = useAuth()
  const { data: work } = useWork(id)
  const { vouch, toggleSave } = useWorkActions(id)
  const toast = useToast()
  const saveFailed = () => toast('Could not update Saved. Try again.', { tone: 'error' })
  const [vouchOpen, setVouchOpen] = useState(false)

  const isOwn = work.authorId === user?.id
  const activeIntents = work.intents.filter((i) => i.status === 'active' || i.status === 'open')

  // Resolves only when every vouch is saved, so the sheet can show the real result.
  const submitVouch = ({ skills, note }) =>
    Promise.all((skills ?? []).map((skill) => vouch.mutateAsync({ skill: skill.toLowerCase(), note })))

  return (
    <>
      <Flex direction="column" pb="6">
        <Flex align="center" justify="between" px="5" py="3" flexShrink="0">
          <IconButton variant="ghost" color="gray" onClick={() => goBack(navigate)} aria-label="Back">
            <ArrowLeftIcon width="20" height="20" />
          </IconButton>
          <IconButton variant="ghost" color="gray" onClick={() => toggleSave.mutate(undefined, { onError: saveFailed })} aria-label={work.isSaved ? 'Unsave' : 'Save'}>
            {work.isSaved ? <BookmarkFilledIcon width="18" height="18" style={{ color: 'var(--accent-9)' }} /> : <BookmarkIcon width="18" height="18" />}
          </IconButton>
        </Flex>

        <Box style={{ height: 200, background: work.cover, flexShrink: 0, overflow: 'hidden' }}>
          {work.coverUrl && <img src={work.coverUrl} alt={work.title} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />}
        </Box>

        <Flex direction="column" px="5" pt="4" gap="4">
          <Flex align="center" gap="2">
            <Box
              asChild={!!work.authorUsername}
              style={{ width: 36, height: 36, borderRadius: '50%', background: 'var(--gray-5)', flexShrink: 0, overflow: 'hidden', padding: 0, border: 0 }}
            >
              {work.authorUsername ? (
                <button type="button" className="tap-target" aria-label={`Open ${work.authorName}'s profile`} onClick={() => navigate(`/profile/${work.authorUsername}`)}>
                  {work.authorAvatarUrl && <img src={work.authorAvatarUrl} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />}
                </button>
              ) : (
                work.authorAvatarUrl && <img src={work.authorAvatarUrl} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
              )}
            </Box>
            <Box style={{ minWidth: 0 }}>
              <Text size="2" weight="bold" style={{ display: 'block' }}>{work.authorName}</Text>
              <Text size="1" color="gray">{work.authorRole || work.typeLabel} · {work.dateLabel}</Text>
            </Box>
          </Flex>

          <Heading size="6">{work.title}</Heading>

          <WorkStatusBadge id={id} work={work} />

          {work.summary && <Text size="2" color="gray">{work.summary}</Text>}

          {work.blocks.map((b) => (
            <Text key={b.key} size="2" color="gray" style={{ whiteSpace: 'pre-wrap' }}>{b.text}</Text>
          ))}

          {work.submission && (
            <Flex direction="column" gap="1">
              <Heading as="h2" size="4">GitHub project</Heading>
              <Flex align="center" gap="2" asChild>
                <a href={work.submission.commitUrl} target="_blank" rel="noreferrer" style={{ color: 'var(--accent-11)' }}>
                  <GitHubLogoIcon /> <Text size="2">{work.submission.repo}</Text>
                </a>
              </Flex>
              <Text size="1" color="gray">
                Submitted at commit {work.submission.shortSha} on {work.submission.branch}, {new Date(work.submission.lockedAt).toLocaleDateString()}. This snapshot is locked.
              </Text>
            </Flex>
          )}

          {work.links.length > 0 && (
            <Flex direction="column" gap="2">
              <Heading as="h2" size="4">Links</Heading>
              {work.links.map((l) => (
                <Flex key={l.url} align="center" gap="2" asChild>
                  <a href={l.url} target="_blank" rel="noreferrer" style={{ color: 'var(--accent-11)' }}>
                    <ExternalLinkIcon /> <Text size="2">{l.label}</Text>
                  </a>
                </Flex>
              ))}
            </Flex>
          )}

          {work.skills.length > 0 && (
            <Flex direction="column" gap="2">
              <Heading as="h2" size="4">Skills</Heading>
              <Flex gap="2" wrap="wrap">
                {work.skills.map((s) => <Chip key={s} label={s} selected={false} />)}
              </Flex>
            </Flex>
          )}

          {activeIntents.length > 0 && (
            <Flex gap="2" wrap="wrap">
              {activeIntents.map((i) => (
                <Badge key={i.id ?? i.label} color="blue" variant="soft">💼 {i.label}</Badge>
              ))}
            </Flex>
          )}

          <Flex align="center" gap="4">
            <Flex align="center" gap="1"><Handshake size={16} color="var(--gray-10)" /><Text size="2" color="gray">{formatWorkCount(work.vouchCount)} vouches</Text></Flex>
            <Flex align="center" gap="1" className="tap-target" asChild>
              <button type="button" aria-label={`${formatWorkCount(work.commentCount)} comments`} onClick={() => navigate(`/posts/${id}/comments`)} style={{ background: 'none', border: 0, padding: 0, cursor: 'pointer' }}>
                <ChatBubbleIcon width="16" height="16" style={{ color: 'var(--gray-10)' }} /><Text size="2" color="gray">{formatWorkCount(work.commentCount)}</Text>
              </button>
            </Flex>
            <Flex align="center" gap="1"><EyeOpenIcon width="16" height="16" style={{ color: 'var(--gray-10)' }} /><Text size="2" color="gray">{formatWorkCount(work.viewCount)}</Text></Flex>
          </Flex>

          {!isOwn && work.skills.length > 0 && (
            <Button size="3" onClick={() => setVouchOpen(true)}>
              <Handshake size={16} /> Vouch for a skill
            </Button>
          )}

          <VerificationPanel id={id} isOwn={isOwn} submitted={!!work.submission} />
          <InterviewEntry id={id} isOwn={isOwn} submitted={!!work.submission} />

          <Box>
            <Heading as="h2" size="4" mb="2">Vouches</Heading>
            <QueryBoundary key={`vouches-${id}`}>
              <VouchList id={id} />
            </QueryBoundary>
          </Box>
        </Flex>
      </Flex>

      <VouchSheet
        open={vouchOpen}
        onClose={() => setVouchOpen(false)}
        post={{ tags: work.skills }}
        onSubmit={submitVouch}
      />
    </>
  )
}

export default function WorkDetailScreen() {
  const { id } = useParams()
  const navigate = useNavigate()
  return (
    <PhoneShell>
      <QueryBoundary
        key={id}
        fallback={(err, retry) => (
          <Flex direction="column" align="center" justify="center" style={{ flex: 1 }} gap="3">
            <Text color="gray">{err?.message || 'Work not found.'}</Text>
            <Button onClick={() => navigate('/work')}>Back to Work</Button>
            <Button variant="soft" onClick={retry}>Retry</Button>
          </Flex>
        )}
      >
        <WorkView id={id} />
      </QueryBoundary>
    </PhoneShell>
  )
}
