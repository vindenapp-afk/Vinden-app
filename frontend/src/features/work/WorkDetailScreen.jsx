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

function VerificationPanel({ id, isOwn }) {
  const { data: report } = useVerification(id, isOwn)
  const request = useRequestVerification(id)
  if (!isOwn) return null

  const busy = isVerificationBusy(report)
  const verified = !!report?.verified
  return (
    <Box style={{ border: '1px solid var(--gray-5)', borderRadius: 'var(--radius-4)', padding: 14 }}>
      <Flex align="center" justify="between" mb="1">
        <Text size="2" weight="bold">Vinden verification</Text>
        <Badge color={verified ? 'green' : busy ? 'amber' : 'gray'} variant="soft">
          {verificationStateLabel(report)}
        </Badge>
      </Flex>
      {report?.confidence != null && (
        <Text size="1" color="gray" style={{ display: 'block' }}>Confidence {report.confidence} · score {report.workScore ?? '—'}</Text>
      )}
      {!verified && (
        <Button size="2" mt="2" variant="soft" disabled={busy || request.isPending} onClick={() => request.mutate()}>
          {request.isPending || busy ? 'Verifying…' : 'Request verification'}
        </Button>
      )}
    </Box>
  )
}

function OwnAssessment({ id }) {
  const { data: report, isPending } = useAssessment(id)
  if (isPending) return null
  if (!report) return <Text size="1" color="gray" style={{ display: 'block', marginTop: 8 }}>Your assessment report is being prepared.</Text>
  return <Box mt="3"><AssessmentReport report={report} /></Box>
}

/** Entry to the one-time AI interview: own work, GitHub submission, verified. */
function InterviewEntry({ id, isOwn, submitted }) {
  const navigate = useNavigate()
  const { data: report } = useVerification(id, isOwn)
  const { data: session } = useInterview(id, isOwn && submitted)
  if (!isOwn || !submitted || report?.status !== 'completed') return null
  return (
    <Box style={{ border: '1px solid var(--gray-5)', borderRadius: 'var(--radius-4)', padding: 14 }}>
      <Flex align="center" justify="between" mb="1">
        <Text size="2" weight="bold">Project interview</Text>
        <Badge color={session?.status === 'completed' ? 'green' : 'gray'} variant="soft">{interviewStatusLabel(session?.status)}</Badge>
      </Flex>
      <Text size="1" color="gray" style={{ display: 'block' }}>
        A short AI interview about this project. It feeds your assessment report.
      </Text>
      <Button size="2" mt="2" variant="soft" onClick={() => navigate(`/work/${id}/interview`)}>
        {!session ? 'Start interview' : session.status === 'in_progress' ? 'Continue interview' : 'View interview'}
      </Button>
      {session && session.status !== 'in_progress' && <OwnAssessment id={id} />}
    </Box>
  )
}

function WorkView({ id }) {
  const navigate = useNavigate()
  const { user } = useAuth()
  const { data: work } = useWork(id)
  const { vouch, toggleSave } = useWorkActions(id)
  const [vouchOpen, setVouchOpen] = useState(false)

  const isOwn = work.authorId === user?.id
  const activeIntents = work.intents.filter((i) => i.status === 'active' || i.status === 'open')

  const submitVouch = ({ skills, note }) => {
    ;(skills ?? []).forEach((skill) => vouch.mutate({ skill: skill.toLowerCase(), note }))
  }

  return (
    <>
      <Flex direction="column" pb="6">
        <Flex align="center" justify="between" px="5" py="3" flexShrink="0">
          <IconButton variant="ghost" color="gray" onClick={() => navigate(-1)} aria-label="Back">
            <ArrowLeftIcon width="20" height="20" />
          </IconButton>
          <IconButton variant="ghost" color="gray" onClick={() => toggleSave.mutate()} aria-label={work.isSaved ? 'Unsave' : 'Save'}>
            {work.isSaved ? <BookmarkFilledIcon width="18" height="18" style={{ color: 'var(--accent-9)' }} /> : <BookmarkIcon width="18" height="18" />}
          </IconButton>
        </Flex>

        <Box style={{ height: 200, background: work.cover, flexShrink: 0, overflow: 'hidden' }}>
          {work.coverUrl && <img src={work.coverUrl} alt={work.title} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />}
        </Box>

        <Flex direction="column" px="5" pt="4" gap="4">
          <Flex align="center" gap="2">
            <Box
              style={{ width: 36, height: 36, borderRadius: '50%', background: 'var(--gray-5)', flexShrink: 0, overflow: 'hidden' }}
              className={work.authorUsername ? 'tap-target' : undefined}
              onClick={() => work.authorUsername && navigate(`/profile/${work.authorUsername}`)}
            >
              {work.authorAvatarUrl && <img src={work.authorAvatarUrl} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />}
            </Box>
            <Box style={{ minWidth: 0 }}>
              <Text size="2" weight="bold" style={{ display: 'block' }}>{work.authorName}</Text>
              <Text size="1" color="gray">{work.authorRole || work.typeLabel} · {work.dateLabel}</Text>
            </Box>
          </Flex>

          <Heading size="6">{work.title}</Heading>

          {work.awaitingVerification ? (
            <Badge color="amber" variant="soft" style={{ alignSelf: 'flex-start' }}>
              <ClockIcon /> Awaiting verification
            </Badge>
          ) : (
            <Badge color="green" variant="soft" style={{ alignSelf: 'flex-start' }}>
              <CheckCircledIcon /> Verified work
            </Badge>
          )}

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
            <Flex align="center" gap="1" className="tap-target" onClick={() => navigate(`/posts/${id}/comments`)}>
              <ChatBubbleIcon width="16" height="16" style={{ color: 'var(--gray-10)' }} /><Text size="2" color="gray">{formatWorkCount(work.commentCount)}</Text>
            </Flex>
            <Flex align="center" gap="1"><EyeOpenIcon width="16" height="16" style={{ color: 'var(--gray-10)' }} /><Text size="2" color="gray">{formatWorkCount(work.viewCount)}</Text></Flex>
          </Flex>

          {!isOwn && work.skills.length > 0 && (
            <Button size="3" onClick={() => setVouchOpen(true)}>
              <Handshake size={16} /> Vouch for a skill
            </Button>
          )}

          <VerificationPanel id={id} isOwn={isOwn} />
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
