import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Flex, Text, Heading, Box, IconButton, Button, Separator, Badge, DropdownMenu, AlertDialog } from '@radix-ui/themes'
import { ArrowLeftIcon, BookmarkIcon, BookmarkFilledIcon, DotsHorizontalIcon } from '@radix-ui/react-icons'
import { Flag } from 'lucide-react'
import PhoneShell from '../../components/PhoneShell.jsx'
import Chip from '../../components/Chip.jsx'
import ReasonSheet from '../../components/ReasonSheet.jsx'
import QueryBoundary from '../../components/QueryBoundary.jsx'
import { useJob, useJobActions } from '../../services/jobs.hooks.js'
import { isResumeRequired } from '../../services/jobs.js'
import { useApplyPreview } from '../../services/evidence.hooks.js'
import { goBack } from '../../utils/goBack.js'
import { useToast } from '../../state/ToastProvider.jsx'

const REPORT_REASONS = ['Spam or scam', 'Misleading listing', 'Discriminatory', 'Duplicate', 'Other']

/** Before applying: exactly what the company will receive (dry run). */
function ApplyPreview({ open }) {
  const { data, isPending, isError, refetch } = useApplyPreview(open)
  if (isPending) return <Text size="2" color="gray" role="status">Checking what will be shared…</Text>
  if (isError) {
    return (
      <Flex gap="2" align="center">
        <Text size="2" color="red" role="alert">Could not load the preview.</Text>
        <Button size="1" variant="soft" onClick={() => refetch()}>Try again</Button>
      </Flex>
    )
  }
  const works = data.evidence?.works ?? []
  return (
    <Flex direction="column" gap="2">
      <Text size="2">The company will receive:</Text>
      <ul style={{ margin: 0, paddingLeft: 18, display: 'flex', flexDirection: 'column', gap: 4 }}>
        <li><Text size="2">{data.hasResume ? 'Your résumé' : 'Your résumé (none on file yet: add one in job preferences first)'}</Text></li>
        <li><Text size="2">Your profile (name, headline, experience)</Text></li>
        {works.length === 0 ? (
          <li><Text size="2" color="gray">No verified works yet, so no work evidence.</Text></li>
        ) : (
          works.map((w) => (
            <li key={w.postId}>
              <Text size="2">
                <b>{w.title}</b>
                {w.repo ? ` (${w.repo}${w.shortSha ? ` @ ${w.shortSha}` : ''})` : ''}
                {w.confidence != null ? `: verification ${w.confidence}/100` : ''}
                {w.assessment ? ', with the full assessment report including short excerpts of your interview answers' : ''}
              </Text>
            </li>
          ))
        )}
      </ul>
      <Text size="1" color="gray">
        This package is frozen when you apply: later changes to your works do not update it. You can review it any time under Applied jobs.
      </Text>
    </Flex>
  )
}

function JobView({ id }) {
  const navigate = useNavigate()
  const { data: job } = useJob(id)
  const { toggleSave, apply, report } = useJobActions(id)
  const toast = useToast()
  const saveFailed = () => toast('Could not update Saved. Try again.', { tone: 'error' })
  const [reportOpen, setReportOpen] = useState(false)
  const [notice, setNotice] = useState(null)
  const [previewOpen, setPreviewOpen] = useState(false)

  const doApply = () => {
    setPreviewOpen(false)
    apply.mutate(undefined, {
      onError: (err) =>
        setNotice(
          isResumeRequired(err)
            ? 'Add a résumé to your job preferences before applying.'
            : err?.message || 'Could not submit your application.',
        ),
      onSuccess: () => setNotice(null),
    })
  }

  return (
    <>
      <Flex direction="column" pb="6">
        <Flex align="center" justify="between" px="5" py="3" flexShrink="0">
          <IconButton variant="ghost" color="gray" onClick={() => goBack(navigate)} aria-label="Back">
            <ArrowLeftIcon width="20" height="20" />
          </IconButton>
          <Heading as="h2" size="4" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flex: 1, textAlign: 'center' }}>
            {job.title}
          </Heading>
          <IconButton variant="ghost" color="gray" onClick={() => toggleSave.mutate(undefined, { onError: saveFailed })} aria-label={job.isSaved ? 'Unsave' : 'Save'}>
            {job.isSaved ? <BookmarkFilledIcon width="18" height="18" style={{ color: 'var(--accent-9)' }} /> : <BookmarkIcon width="18" height="18" />}
          </IconButton>
        </Flex>

        <Flex direction="column" px="5" gap="5">
          <Flex align="center" gap="3" className={job.company.id ? 'tap-target' : undefined} onClick={() => job.company.id && navigate(`/company/${job.company.id}`)}>
            <Box style={{ width: 64, height: 64, borderRadius: 'var(--radius-3)', background: job.company.logo, flexShrink: 0 }} />
            <Box style={{ minWidth: 0 }}>
              <Text size="5" weight="bold" style={{ display: 'block' }}>{job.company.name}</Text>
              {job.company.tagline && <Text size="2" color="gray" style={{ display: 'block' }}>{job.company.tagline}</Text>}
              {job.company.sizeLabel && <Text size="1" color="gray">{job.company.sizeLabel}</Text>}
            </Box>
          </Flex>

          <Flex direction="column" gap="2">
            <Heading size="6">{job.title}</Heading>
            <Text size="2" color="gray">{job.employmentLabel} • {job.workMode} • {job.salary}</Text>
            <Text size="1" weight="bold" style={{ color: job.statusColor === 'amber' ? 'var(--amber-11)' : 'var(--jade-11)' }}>
              {job.statusLabel}
            </Text>
            <Text size="1" color="gray">{job.postedLabel}</Text>
            {job.matchScore != null && (
              <Badge color="green" variant="soft" style={{ alignSelf: 'flex-start' }}>
                {Math.round(job.matchScore * 100)}% match
              </Badge>
            )}
          </Flex>

          <Flex direction="column" style={{ border: '1px solid var(--gray-5)', borderRadius: 'var(--radius-4)', padding: 16 }}>
            {[
              ['Location', job.location],
              ['Work Mode', job.workMode],
              ['Visa Sponsorship', job.visaSponsorship],
            ].map(([label, value], i, arr) => (
              <Box key={label}>
                <Flex align="center" justify="between" py="3">
                  <Text size="2" color="gray">{label}</Text>
                  <Text size="2" weight="medium">{value}</Text>
                </Flex>
                {i < arr.length - 1 && <Separator size="4" />}
              </Box>
            ))}
          </Flex>

          {job.skills.length > 0 && (
            <Flex direction="column" gap="3">
              <Heading as="h2" size="4">Skills</Heading>
              <Flex gap="2" wrap="wrap">
                {job.skills.map((s) => (
                  <Chip
                    key={s}
                    label={s}
                    selected={job.verifiedSkills.includes(s.toLowerCase()) || job.matchedSkills.includes(s.toLowerCase())}
                  />
                ))}
              </Flex>
            </Flex>
          )}

          {job.hiringContact && (
            <Flex direction="column" gap="3">
              <Heading as="h2" size="4">Hiring Contact</Heading>
              <Flex align="center" justify="between">
                <Flex align="center" gap="2" style={{ minWidth: 0 }}>
                  <Box style={{ width: 40, height: 40, borderRadius: '50%', background: job.hiringContact.avatarColor, flexShrink: 0 }} />
                  <Box style={{ minWidth: 0 }}>
                    <Text size="2" weight="bold" style={{ display: 'block' }}>{job.hiringContact.name}</Text>
                    {job.hiringContact.role && <Text size="1" color="gray">{job.hiringContact.role}</Text>}
                  </Box>
                </Flex>
                <DropdownMenu.Root>
                  <DropdownMenu.Trigger>
                    <IconButton variant="ghost" color="gray" aria-label="More">
                      <DotsHorizontalIcon />
                    </IconButton>
                  </DropdownMenu.Trigger>
                  <DropdownMenu.Content align="end">
                    <DropdownMenu.Item color="red" onClick={() => setReportOpen(true)}>
                      <Flag size={14} /> Report job
                    </DropdownMenu.Item>
                  </DropdownMenu.Content>
                </DropdownMenu.Root>
              </Flex>
            </Flex>
          )}

          {job.description && (
            <Flex direction="column" gap="2">
              <Heading as="h2" size="4">About the job</Heading>
              <Text size="2" color="gray" style={{ whiteSpace: 'pre-wrap' }}>{job.description}</Text>
            </Flex>
          )}

          {notice && (
            <Box style={{ background: 'var(--amber-3)', border: '1px solid var(--amber-6)', borderRadius: 'var(--radius-3)', padding: 10 }}>
              <Text size="2" color="amber">{notice}</Text>
            </Box>
          )}

          <Flex align="center" gap="3" mt="2">
            <Button size="3" variant="soft" color="gray" style={{ flex: 1 }} disabled={toggleSave.isPending} onClick={() => toggleSave.mutate(undefined, { onError: saveFailed })}>
              {job.isSaved ? 'Saved' : 'Save'}
            </Button>
            {job.hasApplied ? (
              <Badge size="3" color="green" variant="soft" style={{ flex: 1, justifyContent: 'center', padding: '10px 0' }}>
                Applied
              </Badge>
            ) : (
              <Button size="3" style={{ flex: 1, background: 'var(--gray-12)' }} disabled={apply.isPending} onClick={() => setPreviewOpen(true)}>
                {apply.isPending ? 'Applying…' : 'Apply'}
              </Button>
            )}
          </Flex>
        </Flex>
      </Flex>

      <AlertDialog.Root open={previewOpen} onOpenChange={setPreviewOpen}>
        <AlertDialog.Content maxWidth="460px">
          <AlertDialog.Title>Apply to {job.title}?</AlertDialog.Title>
          <AlertDialog.Description size="2" mb="3">Check what you are sharing before you apply.</AlertDialog.Description>
          <ApplyPreview open={previewOpen} />
          <Flex gap="3" mt="4" justify="end">
            <AlertDialog.Cancel>
              <Button variant="soft" color="gray">Cancel</Button>
            </AlertDialog.Cancel>
            <AlertDialog.Action>
              <Button onClick={doApply}>Apply and share</Button>
            </AlertDialog.Action>
          </Flex>
        </AlertDialog.Content>
      </AlertDialog.Root>

      <ReasonSheet
        open={reportOpen}
        onClose={() => setReportOpen(false)}
        title="Report Job"
        placeholder="Select a reason"
        reasons={REPORT_REASONS}
        submitLabel="Report"
        color="red"
        onSubmit={(reason) => report.mutate(reason, { onSuccess: () => setReportOpen(false) })}
      />
    </>
  )
}

export default function JobDetailScreen() {
  const { id } = useParams()
  const navigate = useNavigate()
  return (
    <PhoneShell>
      <QueryBoundary
        key={id}
        fallback={(err, retry) => (
          <Flex direction="column" align="center" justify="center" style={{ flex: 1 }} gap="3">
            <Text color="gray">{err?.message || 'Job not found.'}</Text>
            <Button onClick={() => navigate('/jobs')}>Back to Jobs</Button>
            <Button variant="soft" onClick={retry}>Retry</Button>
          </Flex>
        )}
      >
        <JobView id={id} />
      </QueryBoundary>
    </PhoneShell>
  )
}
