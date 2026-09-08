import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Flex, Text, Heading, Box, IconButton, Button, TextField, TextArea, Badge } from '@radix-ui/themes'
import {
  Cross1Icon,
  CheckIcon,
  ArrowLeftIcon,
  ArrowRightIcon,
  MagnifyingGlassIcon,
  PlusIcon,
  GitHubLogoIcon,
  FigmaLogoIcon,
  FileIcon,
  Link2Icon,
  VideoIcon,
} from '@radix-ui/react-icons'
import PhoneShell from '../../components/PhoneShell.jsx'
import Chip from '../../components/Chip.jsx'
import { COMMUNITIES } from '../../data/mockData.js'
import { SELF_PROFILE } from '../../data/profileData.js'
import { UPLOAD_SOURCE_OPTIONS, UPLOAD_INTENT_OPTIONS, createWorkPost, deriveStatusFromIntents } from '../../data/workData.js'

const TOTAL_STEPS = 5

const SOURCE_ICON = {
  github: <GitHubLogoIcon width="20" height="20" />,
  figma: <FigmaLogoIcon width="20" height="20" />,
  pdf: <FileIcon width="20" height="20" />,
  url: <Link2Icon width="20" height="20" />,
  loom: <VideoIcon width="20" height="20" />,
}

// AI-simulated skill extraction: seeds the Details step's skill chips based
// on the chosen source, standing in for Hatch reading the repo/file itself.
const SOURCE_SKILL_SUGGESTIONS = {
  github: ['React', 'Node.js', 'TypeScript'],
  figma: ['UI/UX', 'Design Systems', 'Prototyping'],
  pdf: ['Case Study', 'Research'],
  url: ['Web Design', 'Product'],
  loom: ['Communication', 'Product Demo'],
}

function formatMonthYear(date = new Date()) {
  return date.toLocaleDateString('en-US', { month: 'short', year: 'numeric' })
}

function ProgressBar({ step }) {
  return (
    <Flex gap="1" px="5" pb="3">
      {Array.from({ length: TOTAL_STEPS }).map((_, i) => (
        <Box
          key={i}
          style={{ flex: 1, height: 4, borderRadius: 999, background: i < step ? 'var(--accent-9)' : 'var(--gray-4)' }}
        />
      ))}
    </Flex>
  )
}

function StepHeader({ step, label }) {
  return (
    <Text size="1" color="gray" style={{ display: 'block', marginBottom: 20 }}>
      Step {step} of {TOTAL_STEPS} · {label}
    </Text>
  )
}

function SourceStep({ source, setSource }) {
  return (
    <Box px="5">
      <StepHeader step={1} label="Source" />
      <Heading size="5" mb="4">Where does this work live?</Heading>
      <Flex direction="column" gap="2">
        {UPLOAD_SOURCE_OPTIONS.map((opt) => {
          const selected = source === opt.id
          return (
            <Flex
              key={opt.id}
              align="center"
              justify="between"
              className="tap-target"
              onClick={() => setSource(opt.id)}
              p="3"
              style={{
                border: selected ? '1.5px solid var(--accent-9)' : '1px solid var(--gray-5)',
                borderRadius: 'var(--radius-4)',
                background: selected ? 'var(--accent-2)' : 'transparent',
              }}
            >
              <Flex align="center" gap="3">
                <Box style={{ color: 'var(--gray-11)' }}>{SOURCE_ICON[opt.id]}</Box>
                <Box>
                  <Text size="3" weight="bold" style={{ display: 'block' }}>{opt.label}</Text>
                  <Text size="1" color="gray">{opt.description}</Text>
                </Box>
              </Flex>
              {selected && (
                <Flex align="center" justify="center" style={{ width: 22, height: 22, borderRadius: '50%', background: 'var(--accent-9)' }}>
                  <CheckIcon style={{ color: 'white' }} width="14" height="14" />
                </Flex>
              )}
            </Flex>
          )
        })}
      </Flex>
      <Text size="1" color="gray" mt="4" style={{ display: 'block' }}>
        Hatch&apos;s AI reads the source to verify authorship and extract skills automatically.
      </Text>
    </Box>
  )
}

function DetailsStep({ source, title, setTitle, description, setDescription, skills, setSkills, date, setDate }) {
  const [skillDraft, setSkillDraft] = useState('')

  const addSkill = () => {
    const value = skillDraft.trim()
    if (value && !skills.includes(value)) setSkills([...skills, value])
    setSkillDraft('')
  }

  return (
    <Box px="5">
      <StepHeader step={2} label="Details" />
      <Flex direction="column" gap="4">
        <Box>
          <Text size="2" weight="bold" style={{ display: 'block', marginBottom: 6 }}>Work title</Text>
          <TextField.Root size="3" placeholder="Give your work a title" value={title} onChange={(e) => setTitle(e.target.value)} />
        </Box>

        <Box>
          <Text size="2" weight="bold" style={{ display: 'block', marginBottom: 6 }}>Short description</Text>
          <TextArea placeholder="What did you build, and what's the outcome?" rows={3} value={description} onChange={(e) => setDescription(e.target.value)} />
        </Box>

        <Box>
          <Text size="2" weight="bold" style={{ display: 'block', marginBottom: 6 }}>
            Skills · AI-extracted from your source ✨
          </Text>
          <Flex gap="2" wrap="wrap" mb="2">
            {skills.map((s) => (
              <Chip key={s} label={`${s} ✕`} selected onClick={() => setSkills(skills.filter((sk) => sk !== s))} />
            ))}
          </Flex>
          <Flex align="center" gap="2">
            <TextField.Root
              size="2"
              placeholder="Add skill"
              value={skillDraft}
              onChange={(e) => setSkillDraft(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && addSkill()}
              style={{ flex: 1 }}
            />
            <IconButton size="2" variant="soft" onClick={addSkill} aria-label="Add skill">
              <PlusIcon />
            </IconButton>
          </Flex>
          <Text size="1" color="gray" mt="1" style={{ display: 'block' }}>
            {source ? 'Detected from your source. Edit freely.' : 'Edit freely — add or remove skills.'}
          </Text>
        </Box>

        <Box>
          <Text size="2" weight="bold" style={{ display: 'block', marginBottom: 6 }}>Date</Text>
          <TextField.Root size="3" value={date} onChange={(e) => setDate(e.target.value)} />
        </Box>
      </Flex>
    </Box>
  )
}

function IntentStep({ intentIds, toggleIntent, intentDetail, setIntentDetail }) {
  return (
    <Box px="5">
      <StepHeader step={3} label="Intent" />
      <Heading size="5" mb="1">What do you want next?</Heading>
      <Text size="2" color="gray" mb="4" style={{ display: 'block' }}>
        Pick one or more. This helps us match you with the right people.
      </Text>
      <Flex direction="column" gap="2">
        {UPLOAD_INTENT_OPTIONS.map((opt) => {
          const selected = intentIds.includes(opt.id)
          return (
            <Box key={opt.id}>
              <Flex
                align="center"
                justify="between"
                className="tap-target"
                onClick={() => toggleIntent(opt.id)}
                p="3"
                style={{
                  border: selected ? '1.5px solid var(--accent-9)' : '1px solid var(--gray-5)',
                  borderRadius: 'var(--radius-4)',
                  background: selected ? 'var(--accent-2)' : 'transparent',
                }}
              >
                <Flex align="center" gap="3">
                  <Text size="4">{opt.emoji}</Text>
                  <Box>
                    <Text size="3" weight="bold" style={{ display: 'block' }}>{opt.label}</Text>
                    <Text size="1" color="gray">{opt.description}</Text>
                  </Box>
                </Flex>
                <Box
                  style={{
                    width: 20,
                    height: 20,
                    borderRadius: 5,
                    border: selected ? 'none' : '1px solid var(--gray-7)',
                    background: selected ? 'var(--accent-9)' : 'transparent',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  {selected && <CheckIcon style={{ color: 'white' }} width="14" height="14" />}
                </Box>
              </Flex>
              {selected && opt.detailPrompt && (
                <Box mt="2" p="3" style={{ border: '1px dashed var(--accent-7)', borderRadius: 'var(--radius-4)', background: 'var(--accent-2)' }}>
                  <Text size="2" weight="medium" color="accent" style={{ display: 'block', marginBottom: 6 }}>
                    {opt.detailPrompt}
                  </Text>
                  <TextField.Root
                    size="2"
                    placeholder={opt.detailPlaceholder}
                    value={intentDetail}
                    onChange={(e) => setIntentDetail(e.target.value)}
                  />
                </Box>
              )}
            </Box>
          )
        })}
      </Flex>
    </Box>
  )
}

function CommunitiesStep({ skills, selectedCommunityIds, toggleCommunity, query, setQuery }) {
  const { suggested, rest } = useMemo(() => {
    const scored = COMMUNITIES.map((c) => {
      const matches = (c.tags || []).filter((tag) => skills.some((s) => s.toLowerCase().includes(tag.toLowerCase()) || tag.toLowerCase().includes(s.toLowerCase())))
      return { community: c, matches }
    })
    const withMatches = scored.filter((s) => s.matches.length > 0)
    const suggestedList = (withMatches.length > 0 ? withMatches : scored).slice(0, 3)
    const suggestedIds = new Set(suggestedList.map((s) => s.community.id))
    return { suggested: suggestedList, rest: COMMUNITIES.filter((c) => !suggestedIds.has(c.id)) }
  }, [skills])

  const filteredRest = rest.filter((c) => c.name.toLowerCase().includes(query.toLowerCase()))

  return (
    <Box px="5">
      <StepHeader step={4} label="Communities" />
      <Heading size="5" mb="1">Share to your communities</Heading>
      <Text size="2" color="gray" mb="4" style={{ display: 'block' }}>
        Get feedback, find collaborators, build reputation.
      </Text>

      <Text size="1" weight="bold" color="gray" style={{ display: 'block', marginBottom: 10, letterSpacing: 0.4 }}>
        SUGGESTED FOR THIS WORK ✨
      </Text>
      <Flex direction="column" gap="2" mb="5">
        {suggested.map(({ community, matches }) => {
          const added = selectedCommunityIds.includes(community.id)
          return (
            <Flex key={community.id} align="center" justify="between" p="2">
              <Flex align="center" gap="3" style={{ minWidth: 0 }}>
                <Box style={{ width: 36, height: 36, borderRadius: 'var(--radius-3)', background: community.cover, flexShrink: 0 }} />
                <Box style={{ minWidth: 0 }}>
                  <Text size="2" weight="bold" style={{ display: 'block' }}>{community.name}</Text>
                  <Text size="1" color="gray">
                    {community.memberCountLabel}{matches.length > 0 ? ` · matches ${matches.join(', ')}` : ''}
                  </Text>
                </Box>
              </Flex>
              <Button size="1" variant={added ? 'soft' : 'outline'} color={added ? 'green' : undefined} onClick={() => toggleCommunity(community.id)}>
                {added ? <><CheckIcon /> Added</> : 'Add'}
              </Button>
            </Flex>
          )
        })}
      </Flex>

      <Text size="1" weight="bold" color="gray" style={{ display: 'block', marginBottom: 10, letterSpacing: 0.4 }}>
        ALL COMMUNITIES
      </Text>
      <Box mb="3">
        <TextField.Root size="2" placeholder="Search communities" value={query} onChange={(e) => setQuery(e.target.value)}>
          <TextField.Slot>
            <MagnifyingGlassIcon />
          </TextField.Slot>
        </TextField.Root>
      </Box>
      <Flex direction="column" gap="1">
        {filteredRest.map((community) => {
          const added = selectedCommunityIds.includes(community.id)
          return (
            <Flex key={community.id} align="center" justify="between" py="2" className="tap-target" onClick={() => toggleCommunity(community.id)}>
              <Flex align="center" gap="3" style={{ minWidth: 0 }}>
                <Box style={{ width: 32, height: 32, borderRadius: 'var(--radius-3)', background: community.cover, flexShrink: 0 }} />
                <Text size="2" weight="medium">{community.name}</Text>
              </Flex>
              <Box
                style={{
                  width: 20,
                  height: 20,
                  borderRadius: 5,
                  border: added ? 'none' : '1px solid var(--gray-7)',
                  background: added ? 'var(--accent-9)' : 'transparent',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                {added && <CheckIcon style={{ color: 'white' }} width="14" height="14" />}
              </Box>
            </Flex>
          )
        })}
      </Flex>
    </Box>
  )
}

function ReviewStep({ source, title, skills, date, intentIds, intentDetail, selectedCommunityIds, authorName }) {
  const communities = COMMUNITIES.filter((c) => selectedCommunityIds.includes(c.id))
  const { status, statusDetail } = deriveStatusFromIntents(intentIds, intentDetail)
  const visibleSkills = skills.slice(0, 3)
  const extraSkillCount = skills.length - visibleSkills.length
  const sourceMeta = UPLOAD_SOURCE_OPTIONS.find((s) => s.id === source)

  return (
    <Box px="5">
      <StepHeader step={5} label="Review" />
      <Box style={{ border: '1px solid var(--gray-5)', borderRadius: 'var(--radius-4)', overflow: 'hidden' }}>
        <Box style={{ height: 120, background: 'linear-gradient(135deg,#1E3A8A,#0EA5E9)' }} />
        <Box p="3">
          <Flex align="center" gap="2" mb="2">
            <Box style={{ width: 32, height: 32, borderRadius: '50%', background: 'var(--accent-9)', flexShrink: 0 }} />
            <Box>
              <Text size="2" weight="bold" style={{ display: 'block' }}>{authorName} @ Hatch</Text>
              <Text size="1" color="gray">{sourceMeta?.categoryLabel} · now</Text>
            </Box>
          </Flex>
          <Text size="4" weight="bold" style={{ display: 'block', marginBottom: 8 }}>
            {title || 'Untitled work'}
          </Text>
          <Flex gap="2" wrap="wrap" mb="2">
            <Badge color="amber" variant="soft" radius="full">⏳ Will verify after publish</Badge>
            {status && (
              <Badge color="orange" variant="soft" radius="full" style={{ whiteSpace: 'normal', textAlign: 'left', maxWidth: '100%' }}>
                💼 {status === 'collab' ? 'Need collaborators' : status === 'hire' ? 'Looking to hire' : 'Open to opportunities'}
                {statusDetail ? `: ${statusDetail}` : ''}
              </Badge>
            )}
          </Flex>
          <Flex gap="2" wrap="wrap" mb="2">
            {visibleSkills.map((s) => (
              <Text key={s} size="1" color="gray">{s}</Text>
            ))}
            {extraSkillCount > 0 && <Text size="1" color="gray">+{extraSkillCount}</Text>}
          </Flex>
          {communities.length > 0 && (
            <Flex gap="2" wrap="wrap">
              {communities.map((c) => (
                <Badge key={c.id} color={c.color} variant="soft" radius="full">{c.name}</Badge>
              ))}
            </Flex>
          )}
        </Box>
      </Box>
      <Text size="2" color="gray" mt="4" style={{ display: 'block' }}>
        On publish, Hatch verifies authorship from your source and scores the work. Skills become vouch-able immediately.
      </Text>
      <Text size="1" color="gray" mt="1" style={{ display: 'block' }}>{date}</Text>
    </Box>
  )
}

export default function WorkUploadFlow({ profile, setWorkPosts }) {
  const navigate = useNavigate()
  const [step, setStep] = useState(1)
  const [source, setSource] = useState(null)
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [skills, setSkills] = useState([])
  const [date, setDate] = useState(() => formatMonthYear())
  const [intentIds, setIntentIds] = useState([])
  const [intentDetail, setIntentDetail] = useState('')
  const [selectedCommunityIds, setSelectedCommunityIds] = useState([])
  const [query, setQuery] = useState('')

  const authorName = profile?.firstName ? `${profile.firstName} ${SELF_PROFILE.name.split(' ').slice(1).join(' ')}`.trim() : SELF_PROFILE.name

  const toggleIntent = (id) => {
    setIntentIds((prev) => (prev.includes(id) ? prev.filter((i) => i !== id) : [...prev, id]))
  }
  const toggleCommunity = (id) => {
    setSelectedCommunityIds((prev) => (prev.includes(id) ? prev.filter((c) => c !== id) : [...prev, id]))
  }

  const goToStep2 = () => {
    setSkills((prev) => (prev.length > 0 ? prev : SOURCE_SKILL_SUGGESTIONS[source] || []))
    setStep(2)
  }

  const handlePublish = () => {
    const communities = COMMUNITIES.filter((c) => selectedCommunityIds.includes(c.id)).map((c) => ({ name: c.name, color: c.color }))
    const post = createWorkPost({
      author: { name: authorName, company: 'Hatch', avatarColor: SELF_PROFILE.avatarColor },
      source,
      title,
      description,
      skills,
      date,
      intentIds,
      intentDetail,
      communities,
    })
    setWorkPosts((prev) => [post, ...prev])
    navigate(`/work/${post.id}`, { replace: true })
  }

  const canNext =
    (step === 1 && !!source) ||
    (step === 2 && title.trim().length > 0) ||
    step === 3 ||
    step === 4

  return (
    <PhoneShell
      footer={
        <Flex align="center" gap="3" px="5" py="3" style={{ borderTop: '1px solid var(--gray-4)' }}>
          {step > 1 ? (
            <Button size="3" variant="soft" color="gray" style={{ flex: 1 }} onClick={() => setStep((s) => s - 1)}>
              <ArrowLeftIcon /> Back
            </Button>
          ) : (
            <Box style={{ flex: 1 }} />
          )}
          {step === 3 && (
            <Button size="3" variant="ghost" color="gray" onClick={() => setStep(4)}>
              Skip for now
            </Button>
          )}
          {step === 4 && (
            <Button size="3" variant="ghost" color="gray" onClick={() => setStep(5)}>
              Just publish to my profile
            </Button>
          )}
          {step < 5 ? (
            <Button
              size="3"
              style={{ flex: 1 }}
              disabled={!canNext}
              onClick={() => (step === 1 ? goToStep2() : setStep((s) => s + 1))}
            >
              {step === 3 ? 'Continue' : step === 4 ? 'Continue' : 'Next'} <ArrowRightIcon />
            </Button>
          ) : (
            <Button size="3" style={{ flex: 1 }} disabled={!title.trim()} onClick={handlePublish}>
              Publish
            </Button>
          )}
        </Flex>
      }
    >
      <Flex direction="column" pb="4">
        <Flex align="center" justify="between" px="5" py="3" flexShrink="0">
          <IconButton variant="ghost" color="gray" onClick={() => navigate(-1)} aria-label="Close">
            <Cross1Icon width="18" height="18" />
          </IconButton>
          <Text size="3" weight="bold">Add Work</Text>
          <Text size="2" color="gray">Save</Text>
        </Flex>

        <ProgressBar step={step} />

        {step === 1 && <SourceStep source={source} setSource={setSource} />}
        {step === 2 && (
          <DetailsStep
            source={source}
            title={title}
            setTitle={setTitle}
            description={description}
            setDescription={setDescription}
            skills={skills}
            setSkills={setSkills}
            date={date}
            setDate={setDate}
          />
        )}
        {step === 3 && (
          <IntentStep intentIds={intentIds} toggleIntent={toggleIntent} intentDetail={intentDetail} setIntentDetail={setIntentDetail} />
        )}
        {step === 4 && (
          <CommunitiesStep skills={skills} selectedCommunityIds={selectedCommunityIds} toggleCommunity={toggleCommunity} query={query} setQuery={setQuery} />
        )}
        {step === 5 && (
          <ReviewStep
            source={source}
            title={title}
            skills={skills}
            date={date}
            intentIds={intentIds}
            intentDetail={intentDetail}
            selectedCommunityIds={selectedCommunityIds}
            authorName={authorName}
          />
        )}
      </Flex>
    </PhoneShell>
  )
}
