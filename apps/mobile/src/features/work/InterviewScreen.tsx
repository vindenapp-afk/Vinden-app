import { useEffect, useRef, useState } from 'react'
import { AccessibilityInfo, ScrollView } from 'react-native'
import { router } from 'expo-router'
import { Box, Text, IconButton, Button, Badge, Select, TextArea, Checkbox } from '../../ui'
import {
  INTERVIEW_DISCLOSURE,
  INTERVIEW_DISCLOSURE_POINTS,
  INTERVIEW_INTRO,
  ROLE_FAMILIES,
  interviewEndLabel,
  interviewStatusLabel,
  interviewTimeLeft,
} from '../../services/interview'
import { useInterview, useInterviewActions } from '../../services/interview.hooks'

const MAX_ANSWER = 4000

/** Time left, re-rendered every 30 s; null without `endsAt`. */
function TimeLeft({ endsAt }: { endsAt?: string | null }) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!endsAt) return undefined
    const t = setInterval(() => setNow(Date.now()), 30_000)
    return () => clearInterval(t)
  }, [endsAt])
  const line = interviewTimeLeft(endsAt, now)
  return line ? <Text variant="caption" color="textMuted">{line}</Text> : null
}

function StartPanel({ postId }: { postId: string }) {
  const { start } = useInterviewActions(postId)
  const [role, setRole] = useState('')
  const [consent, setConsent] = useState(false)
  return (
    <Box gap={4}>
      <Text variant="body" color="textMuted">
        {INTERVIEW_INTRO}
      </Text>
      <Box gap={2}>
        <Text variant="bodyStrong">Role you are targeting</Text>
        <Text variant="caption" color="textMuted">
          This sets which skills the report weighs most. You cannot change it later for this project.
        </Text>
        <Select
          options={ROLE_FAMILIES.map((r) => ({ value: r.key, label: r.label }))}
          value={role || undefined}
          onValueChange={setRole}
          placeholder="Choose a role"
          size={3}
        />
      </Box>
      <Box gap={2}>
        <Text variant="bodyStrong">Before you start</Text>
        {INTERVIEW_DISCLOSURE_POINTS.map((p) => (
          <Box key={p} flexDirection="row" gap={2}>
            <Text variant="body" color="textMuted">•</Text>
            <Text variant="body" color="textMuted" style={{ flex: 1 }}>{p}</Text>
          </Box>
        ))}
      </Box>
      <Box flexDirection="row" gap={2} alignItems="center">
        <Checkbox checked={consent} onValueChange={setConsent} accessibilityLabel={INTERVIEW_DISCLOSURE} />
        <Text variant="body" style={{ flex: 1 }} onPress={() => setConsent(!consent)}>
          {INTERVIEW_DISCLOSURE}
        </Text>
      </Box>
      {start.error ? (
        <Text variant="body" color="dangerText" accessibilityRole="alert">{(start.error as any).message}</Text>
      ) : null}
      <Button size={3} disabled={!role || !consent || start.isPending} onPress={() => start.mutate(role)}>
        {start.isPending ? 'Preparing your first question…' : 'Start interview'}
      </Button>
    </Box>
  )
}

function QuestionPanel({ postId, session }: { postId: string; session: any }) {
  const { answer } = useInterviewActions(postId)
  const [text, setText] = useState('')
  const [truncated, setTruncated] = useState(false)
  const q = session.current
  const firstRender = useRef(true)
  // Announce each new question for screen-reader users.
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false
      return
    }
    AccessibilityInfo.announceForAccessibility?.(`Question ${q.idx + 1}. ${q.question}`)
  }, [q.idx, q.question])
  const canSend = !!text.trim() && !answer.isPending
  const submit = () => {
    if (!canSend) return
    answer.mutate(
      { idx: q.idx, answer: text.trim() },
      {
        onSuccess: () => {
          setText('')
          setTruncated(false)
        },
      },
    )
  }
  return (
    <Box gap={3}>
      <Text variant="caption" color="textMuted">Question {q.idx + 1} of up to {session.maxQuestions}</Text>
      <Text variant="title" accessibilityRole="header">{q.question}</Text>
      <TextArea
        value={text}
        onChangeText={(v) => {
          setTruncated(v.length > MAX_ANSWER)
          setText(v.slice(0, MAX_ANSWER))
        }}
        placeholder="Answer in your own words: what you built, why, and the trade-offs."
        accessibilityLabel="Your answer"
        size={3}
      />
      <Text
        variant="caption"
        color={truncated ? 'dangerText' : 'textMuted'}
        accessibilityRole={truncated ? 'alert' : undefined}
      >
        {text.length}/{MAX_ANSWER}
        {truncated ? ' · Your text was cut at the limit.' : ''}
      </Text>
      {answer.error ? (
        <Text variant="body" color="dangerText" accessibilityRole="alert">
          {(answer.error as any).message} Your answer is kept; send it again.
        </Text>
      ) : null}
      <Button size={3} disabled={!canSend} onPress={submit}>
        {answer.isPending ? 'Evaluating…' : 'Send answer'}
      </Button>
    </Box>
  )
}

function Body({ postId }: { postId: string }) {
  const { data: session, isPending, isError, refetch } = useInterview(postId) as any
  if (isPending) return <Text variant="body" color="textMuted">Loading…</Text>
  if (isError) {
    return (
      <Box gap={2} alignItems="flex-start">
        <Text variant="body" color="dangerText" accessibilityRole="alert">Could not load the interview.</Text>
        <Button size={2} variant="soft" color="neutral" onPress={() => refetch()}>Try again</Button>
      </Box>
    )
  }
  if (!session) return <StartPanel postId={postId} />
  const endLine = interviewEndLabel({
    reason: session.endReason,
    answered: session.history.length,
    maxQuestions: session.maxQuestions,
  })
  const statusColor = session.status === 'completed' ? 'success' : session.status === 'in_progress' ? 'accent' : 'warning'
  return (
    <Box gap={4}>
      <Box flexDirection="row" alignItems="center" gap={2}>
        <Badge color={statusColor}>{interviewStatusLabel(session.status)}</Badge>
        <Text variant="caption" color="textMuted">{session.history.length} answered</Text>
      </Box>
      {session.status === 'in_progress' ? <TimeLeft endsAt={session.endsAt} /> : null}
      {session.status === 'in_progress' && session.current ? <QuestionPanel postId={postId} session={session} /> : null}
      {session.status === 'in_progress' && !session.current ? (
        <Text variant="body" color="textMuted">Preparing the next question… this screen updates by itself.</Text>
      ) : null}
      {session.status !== 'in_progress' ? (
        <Box gap={2} alignItems="flex-start">
          {endLine ? <Text variant="bodyStrong">{endLine}</Text> : null}
          <Text variant="body" color="textMuted">
            {session.status === 'completed'
              ? 'Interview complete. Your assessment report is on the work page.'
              : session.status === 'abandoned'
                ? 'This interview was closed after a long time without answers. Answers you gave count toward the assessment report.'
                : 'The interview ended early (time or budget ran out). Your answers so far count toward the assessment report.'}
          </Text>
          <Button size={2} variant="soft" onPress={() => router.replace(('/work/' + postId) as any)}>
            View report
          </Button>
        </Box>
      ) : null}
      {session.history.length > 0 ? (
        <Box gap={3}>
          <Text variant="title">Your answers</Text>
          {session.history.map((h: any) => (
            <Box key={h.idx} gap={1}>
              <Text variant="bodyStrong">{h.question}</Text>
              <Text variant="body" color="textMuted">{h.answer}</Text>
            </Box>
          ))}
        </Box>
      ) : null}
    </Box>
  )
}

/**
 * One-time AI interview about a submitted, verified project (text mode).
 * Port of apps/web/src/features/work/InterviewScreen.jsx.
 */
export default function InterviewScreen({ id }: { id: string }) {
  return (
    <Box flex={1} backgroundColor="bg">
      <Box flexDirection="row" alignItems="center" gap={3} paddingHorizontal={5} paddingVertical={3}>
        <IconButton
          name="arrowLeft"
          accessibilityLabel="Back"
          variant="ghost"
          color="neutral"
          onPress={() => (router.canGoBack() ? router.back() : router.replace(('/work/' + id) as any))}
        />
        <Text variant="heading">AI project interview</Text>
      </Box>
      <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 48 }} keyboardShouldPersistTaps="handled">
        <Body postId={id} />
      </ScrollView>
    </Box>
  )
}
