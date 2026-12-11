import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Flex, Text, Heading, IconButton, Button, Box, Badge, Select, TextArea, Checkbox, Callout } from '@radix-ui/themes'
import { ArrowLeftIcon, ExclamationTriangleIcon } from '@radix-ui/react-icons'
import PhoneShell from '../../components/PhoneShell.jsx'
import {
  INTERVIEW_DISCLOSURE,
  INTERVIEW_DISCLOSURE_POINTS,
  INTERVIEW_INTRO,
  ROLE_FAMILIES,
  interviewEndLabel,
  interviewStatusLabel,
  interviewTimeLeft,
} from '../../services/interview.js'
import { useInterview, useInterviewActions } from '../../services/interview.hooks.js'
import { goBack } from '../../utils/goBack.js'

const MAX_ANSWER = 4000

/** Re-renders every 30 s so the time-left line stays current. */
function useTimeLeft(endsAt) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!endsAt) return undefined
    const t = setInterval(() => setNow(Date.now()), 30_000)
    return () => clearInterval(t)
  }, [endsAt])
  return interviewTimeLeft(endsAt, now)
}

function TimeLeft({ endsAt }) {
  const line = useTimeLeft(endsAt)
  return line ? <Text size="1" color="gray" role="timer">{line}</Text> : null
}

function StartPanel({ postId }) {
  const { start } = useInterviewActions(postId)
  const [role, setRole] = useState('')
  const [consent, setConsent] = useState(false)
  return (
    <Flex direction="column" gap="4">
      <Text size="2" color="gray">
        {INTERVIEW_INTRO}
      </Text>
      <Box>
        <Text size="2" weight="bold" style={{ display: 'block', marginBottom: 8 }}>Role you are targeting</Text>
        <Text size="1" color="gray" style={{ display: 'block', marginBottom: 8 }}>
          This sets which skills the report weighs most. You cannot change it later for this project.
        </Text>
        <Select.Root value={role || undefined} onValueChange={setRole}>
          <Select.Trigger placeholder="Choose a role" aria-label="Role you are targeting" style={{ width: '100%' }} />
          <Select.Content>
            {ROLE_FAMILIES.map((r) => <Select.Item key={r.key} value={r.key}>{r.label}</Select.Item>)}
          </Select.Content>
        </Select.Root>
      </Box>
      <Box>
        <Text size="2" weight="bold" style={{ display: 'block', marginBottom: 8 }}>Before you start</Text>
        <ul style={{ margin: 0, paddingLeft: 18, display: 'flex', flexDirection: 'column', gap: 6 }}>
          {INTERVIEW_DISCLOSURE_POINTS.map((p) => (
            <li key={p}><Text size="2" color="gray">{p}</Text></li>
          ))}
        </ul>
      </Box>
      <Text as="label" size="2">
        <Flex gap="2" align="start">
          <Checkbox checked={consent} onCheckedChange={(v) => setConsent(v === true)} />
          <span>{INTERVIEW_DISCLOSURE}</span>
        </Flex>
      </Text>
      {start.error && <Text size="2" color="red" role="alert">{start.error.message}</Text>}
      <Button size="3" disabled={!role || !consent || start.isPending} onClick={() => start.mutate(role)}>
        {start.isPending ? 'Preparing your first question…' : 'Start interview'}
      </Button>
    </Flex>
  )
}

function QuestionPanel({ postId, session }) {
  const { answer } = useInterviewActions(postId)
  const [text, setText] = useState('')
  const [truncated, setTruncated] = useState(false)
  const questionRef = useRef(null)
  const q = session.current
  // Move focus to each new question so keyboard and screen-reader users hear it.
  useEffect(() => {
    questionRef.current?.focus()
  }, [q.idx])
  const canSend = !!text.trim() && !answer.isPending
  const submit = () => {
    if (!canSend) return
    answer.mutate({ idx: q.idx, answer: text.trim() }, { onSuccess: () => { setText(''); setTruncated(false) } })
  }
  return (
    <Flex direction="column" gap="3">
      <Text size="1" color="gray">Question {q.idx + 1} of up to {session.maxQuestions}</Text>
      <Text size="3" weight="bold" ref={questionRef} tabIndex={-1} aria-live="polite" style={{ outline: 'none' }}>{q.question}</Text>
      <TextArea
        value={text}
        onChange={(e) => {
          const v = e.target.value
          setTruncated(v.length > MAX_ANSWER)
          setText(v.slice(0, MAX_ANSWER))
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
            e.preventDefault()
            submit()
          }
        }}
        placeholder="Answer in your own words: what you built, why, and the trade-offs."
        style={{ minHeight: 160 }}
        aria-label="Your answer"
        aria-describedby="answer-help"
      />
      <Text size="1" color={truncated ? 'red' : 'gray'} id="answer-help" role={truncated ? 'alert' : undefined}>
        {text.length}/{MAX_ANSWER}{truncated ? ' · Your text was cut at the limit.' : ''} · Ctrl+Enter to send
      </Text>
      {answer.error && (
        <Callout.Root color="red" size="1">
          <Callout.Icon><ExclamationTriangleIcon /></Callout.Icon>
          <Callout.Text>{answer.error.message} Your answer is kept; send it again.</Callout.Text>
        </Callout.Root>
      )}
      <Button size="3" disabled={!canSend} onClick={submit}>
        {answer.isPending ? 'Evaluating…' : 'Send answer'}
      </Button>
    </Flex>
  )
}

function Body({ postId }) {
  const { data: session, isPending, isError, refetch } = useInterview(postId)
  if (isPending) return <Text size="2" color="gray" role="status">Loading…</Text>
  if (isError) {
    return (
      <Flex direction="column" gap="2" align="start">
        <Text size="2" color="red" role="alert">Could not load the interview.</Text>
        <Button size="1" variant="soft" onClick={() => refetch()}>Try again</Button>
      </Flex>
    )
  }
  if (!session) return <StartPanel postId={postId} />
  const endLine = interviewEndLabel({
    reason: session.endReason,
    answered: session.history.length,
    maxQuestions: session.maxQuestions,
  })
  return (
    <Flex direction="column" gap="4">
      <Flex align="center" gap="2">
        <Badge color={session.status === 'completed' ? 'green' : session.status === 'in_progress' ? 'indigo' : 'amber'} variant="soft">
          {interviewStatusLabel(session.status)}
        </Badge>
        <Text size="1" color="gray">{session.history.length} answered</Text>
      </Flex>
      {session.status === 'in_progress' && <TimeLeft endsAt={session.endsAt} />}
      {session.status === 'in_progress' && session.current && <QuestionPanel postId={postId} session={session} />}
      {session.status === 'in_progress' && !session.current && (
        <Text size="2" color="gray" role="status">Preparing the next question… this page updates by itself.</Text>
      )}
      {session.status !== 'in_progress' && (
        <Flex direction="column" gap="2" align="start" role="status">
          {endLine && <Text size="2" weight="bold">{endLine}</Text>}
          <Text size="2" color="gray">
            {session.status === 'completed'
              ? 'Interview complete. Your assessment report is on the work page.'
              : session.status === 'abandoned'
                ? 'This interview was closed after a long time without answers. Answers you gave count toward the assessment report.'
                : 'The interview ended early (time or budget ran out). Your answers so far count toward the assessment report.'}
          </Text>
          <Button size="2" variant="soft" asChild>
            <Link to={`/work/${postId}#assessment`}>View report</Link>
          </Button>
        </Flex>
      )}
      {session.history.length > 0 && (
        <Box>
          <Heading as="h2" size="3" mb="2">Your answers</Heading>
          <Flex direction="column" gap="3">
            {session.history.map((h) => (
              <Box key={h.idx}>
                <Text size="2" weight="bold" style={{ display: 'block' }}>{h.question}</Text>
                <Text size="2" color="gray" style={{ whiteSpace: 'pre-wrap' }}>{h.answer}</Text>
              </Box>
            ))}
          </Flex>
        </Box>
      )}
    </Flex>
  )
}

/** One-time AI interview about a submitted, verified project (text mode). */
export default function InterviewScreen() {
  const navigate = useNavigate()
  const { id } = useParams()
  return (
    <PhoneShell>
      <Flex direction="column" pb="6">
        <Flex align="center" gap="3" px="5" py="3" flexShrink="0">
          <IconButton variant="ghost" color="gray" onClick={() => goBack(navigate)} aria-label="Back">
            <ArrowLeftIcon width="20" height="20" />
          </IconButton>
          <Heading size="5">AI project interview</Heading>
        </Flex>
        <Flex direction="column" px="5">
          <Body postId={id} />
        </Flex>
      </Flex>
    </PhoneShell>
  )
}
