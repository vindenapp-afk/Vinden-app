import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Flex, Text, Heading, IconButton, Button, Box, Badge, Select, TextArea, Checkbox, Callout } from '@radix-ui/themes'
import { ArrowLeftIcon, ExclamationTriangleIcon } from '@radix-ui/react-icons'
import PhoneShell from '../../components/PhoneShell.jsx'
import {
  INTERVIEW_DISCLOSURE,
  ROLE_FAMILIES,
  interviewStatusLabel,
} from '../../services/interview.js'
import { useInterview, useInterviewActions } from '../../services/interview.hooks.js'

const MAX_ANSWER = 4000

function StartPanel({ postId }) {
  const { start } = useInterviewActions(postId)
  const [role, setRole] = useState('backend')
  const [consent, setConsent] = useState(false)
  return (
    <Flex direction="column" gap="4">
      <Text size="2" color="gray">
        A short interview about this project. Questions come from what verification found in your repository at the submitted commit.
        You can leave and come back: it resumes at the current question. Each project gets one interview.
      </Text>
      <Box>
        <Text size="2" weight="bold" style={{ display: 'block', marginBottom: 8 }}>Role you are targeting</Text>
        <Select.Root value={role} onValueChange={setRole}>
          <Select.Trigger aria-label="Role family" style={{ width: '100%' }} />
          <Select.Content>
            {ROLE_FAMILIES.map((r) => <Select.Item key={r.key} value={r.key}>{r.label}</Select.Item>)}
          </Select.Content>
        </Select.Root>
      </Box>
      <Text as="label" size="2">
        <Flex gap="2" align="start">
          <Checkbox checked={consent} onCheckedChange={(v) => setConsent(v === true)} />
          <span>{INTERVIEW_DISCLOSURE}</span>
        </Flex>
      </Text>
      {start.error && <Text size="2" color="red" role="alert">{start.error.message}</Text>}
      <Button size="3" disabled={!consent || start.isPending} onClick={() => start.mutate(role)}>
        {start.isPending ? 'Preparing your first question…' : 'Start interview'}
      </Button>
    </Flex>
  )
}

function QuestionPanel({ postId, session }) {
  const { answer } = useInterviewActions(postId)
  const [text, setText] = useState('')
  const q = session.current
  const submit = () => answer.mutate({ idx: q.idx, answer: text.trim() }, { onSuccess: () => setText('') })
  return (
    <Flex direction="column" gap="3">
      <Text size="1" color="gray">Question {q.idx + 1} of up to {session.maxQuestions}</Text>
      <Text size="3" weight="bold">{q.question}</Text>
      <TextArea
        value={text}
        onChange={(e) => setText(e.target.value.slice(0, MAX_ANSWER))}
        placeholder="Answer in your own words: what you built, why, and the trade-offs."
        style={{ minHeight: 160 }}
        aria-label="Your answer"
      />
      <Text size="1" color="gray">{text.length}/{MAX_ANSWER}</Text>
      {answer.error && (
        <Callout.Root color="red" size="1">
          <Callout.Icon><ExclamationTriangleIcon /></Callout.Icon>
          <Callout.Text>{answer.error.message} Your answer is kept; send it again.</Callout.Text>
        </Callout.Root>
      )}
      <Button size="3" disabled={!text.trim() || answer.isPending} onClick={submit}>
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
  return (
    <Flex direction="column" gap="4">
      <Flex align="center" gap="2">
        <Badge color={session.status === 'completed' ? 'green' : session.status === 'in_progress' ? 'indigo' : 'amber'} variant="soft">
          {interviewStatusLabel(session.status)}
        </Badge>
        <Text size="1" color="gray">{session.history.length} answered</Text>
      </Flex>
      {session.status === 'in_progress' && session.current && <QuestionPanel postId={postId} session={session} />}
      {session.status === 'in_progress' && !session.current && (
        <Text size="2" color="gray">Preparing the next question… <Button size="1" variant="ghost" onClick={() => refetch()}>Refresh</Button></Text>
      )}
      {session.status !== 'in_progress' && (
        <Text size="2" color="gray">
          {session.status === 'completed'
            ? 'Interview complete. Your assessment report is on the work page.'
            : 'The interview ended early. Your answers so far count toward the assessment report on the work page.'}
        </Text>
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
          <IconButton variant="ghost" color="gray" onClick={() => navigate(-1)} aria-label="Back">
            <ArrowLeftIcon width="20" height="20" />
          </IconButton>
          <Heading size="5">Project interview</Heading>
        </Flex>
        <Flex direction="column" px="5">
          <Body postId={id} />
        </Flex>
      </Flex>
    </PhoneShell>
  )
}
