import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Flex, Text, Heading, Box, IconButton, Button, Badge } from '@radix-ui/themes'
import { ArrowLeftIcon, CheckCircledIcon, DashboardIcon } from '@radix-ui/react-icons'
import { MapPin } from 'lucide-react'
import PhoneShell from '../../components/PhoneShell.jsx'
import JobCard from '../../components/JobCard.jsx'
import QueryBoundary from '../../components/QueryBoundary.jsx'
import { useCompany, useCompanyTab, useCompanyJobs, useFollowCompany } from '../../services/company.hooks.js'
import { compactCount, SIZE_LABELS, TYPE_LABELS, STAGE_LABELS } from '../../services/company.js'

const TABS = ['Overview', 'Jobs', 'People', 'About']

function OverviewTab({ id }) {
  const { data } = useCompanyTab(id, 'overview')
  const rails = [
    ['Highlights', data.highlights],
    ['Recent posts', data.posts],
    ['Blogs', data.blogs],
  ].filter(([, items]) => (items ?? []).length > 0)

  if (rails.length === 0) {
    return <Text size="2" color="gray">This company hasn&apos;t posted anything yet.</Text>
  }
  return (
    <Flex direction="column" gap="5">
      {rails.map(([label, items]) => (
        <Box key={label}>
          <Heading as="h2" size="3" mb="2">{label}</Heading>
          <Flex direction="column" gap="2">
            {items.map((r) => (
              <Text key={r.postId} size="2" color="gray" style={{ display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                {r.contentText || r.job?.roleTitle || 'Untitled'}
              </Text>
            ))}
          </Flex>
        </Box>
      ))}
    </Flex>
  )
}

function JobsTab({ id }) {
  const navigate = useNavigate()
  const { data } = useCompanyJobs(id)
  if (data.jobs.length === 0) return <Text size="2" color="gray">No open roles right now.</Text>
  return (
    <Flex direction="column">
      {data.jobs.map((job) => (
        <JobCard key={job.id} job={job} saved={job.isSaved} onToggleSave={() => {}} onOpen={() => navigate(`/jobs/${job.id}`)} />
      ))}
    </Flex>
  )
}

function PeopleTab({ id }) {
  const navigate = useNavigate()
  const { data } = useCompanyTab(id, 'people')
  const members = data.teamMembers ?? []
  const pymk = data.peopleYouMayKnow ?? []
  return (
    <Flex direction="column" gap="5">
      <Box>
        <Heading as="h2" size="3" mb="2">Team</Heading>
        {members.length === 0 ? (
          <Text size="2" color="gray">No team members listed.</Text>
        ) : (
          members.map((m) => (
            <Flex key={m.userId} align="center" gap="3" py="2" className={m.username ? 'tap-target' : undefined} onClick={() => m.username && navigate(`/profile/${m.username}`)}>
              <Box style={{ width: 36, height: 36, borderRadius: '50%', background: 'var(--gray-5)', flexShrink: 0 }} />
              <Box style={{ minWidth: 0 }}>
                <Text size="2" weight="bold" style={{ display: 'block' }}>{m.name}</Text>
                <Text size="1" color="gray">{m.headline || m.role}</Text>
              </Box>
            </Flex>
          ))
        )}
      </Box>
      {pymk.length > 0 && (
        <Box>
          <Heading as="h2" size="3" mb="2">People you may know</Heading>
          {pymk.map((m) => (
            <Flex key={m.userId} align="center" gap="3" py="2">
              <Box style={{ width: 36, height: 36, borderRadius: '50%', background: 'var(--gray-5)', flexShrink: 0 }} />
              <Text size="2" weight="bold">{m.name}</Text>
            </Flex>
          ))}
        </Box>
      )}
    </Flex>
  )
}

function AboutTab({ id }) {
  const { data } = useCompanyTab(id, 'about')
  const rows = [
    ['Size', data.size ? SIZE_LABELS[data.size] : null],
    ['Type', data.companyType ? TYPE_LABELS[data.companyType] : null],
    ['Stage', data.investmentStage ? STAGE_LABELS[data.investmentStage] : null],
    ['Website', data.websiteUrl],
    ['Locations', (data.locations ?? []).join(', ') || null],
  ].filter(([, v]) => !!v)

  return (
    <Flex direction="column" gap="4">
      {data.description && <Text size="2" color="gray">{data.description}</Text>}
      <Flex direction="column" gap="2">
        {rows.map(([label, value]) => (
          <Flex key={label} align="center" justify="between">
            <Text size="2" color="gray">{label}</Text>
            <Text size="2" weight="medium" style={{ maxWidth: 200, textAlign: 'right' }}>{value}</Text>
          </Flex>
        ))}
      </Flex>
      {(data.benefits ?? []).length > 0 && (
        <Box>
          <Heading as="h2" size="3" mb="2">Benefits</Heading>
          <Flex direction="column" gap="1">
            {data.benefits.map((b) => (
              <Flex key={b} gap="2" align="start"><Text size="2" color="gray">•</Text><Text size="2" color="gray">{b}</Text></Flex>
            ))}
          </Flex>
        </Box>
      )}
    </Flex>
  )
}

function CompanyView({ id }) {
  const navigate = useNavigate()
  const { data: company } = useCompany(id)
  const follow = useFollowCompany(id)
  const [tab, setTab] = useState('Overview')
  const isMember = company.myRole != null

  return (
    <Flex direction="column" pb="6">
      <Box style={{ height: 110, background: company.banner ? `center / cover no-repeat url(${JSON.stringify(company.banner)})` : 'var(--accent-4)', flexShrink: 0, position: 'relative' }}>
        <IconButton variant="solid" color="gray" radius="full" size="2" style={{ position: 'absolute', top: 12, left: 12, background: 'rgba(0,0,0,0.4)' }} onClick={() => navigate(-1)} aria-label="Back">
          <ArrowLeftIcon width="18" height="18" style={{ color: 'white' }} />
        </IconButton>
      </Box>

      <Flex direction="column" px="5" gap="3" style={{ marginTop: -28 }}>
        <Box style={{ width: 60, height: 60, borderRadius: 'var(--radius-3)', background: company.logo, border: '3px solid var(--color-surface)' }} />
        <Flex align="center" gap="2">
          <Heading size="6">{company.name}</Heading>
          {company.isVerified && <CheckCircledIcon style={{ color: 'var(--accent-9)' }} />}
        </Flex>
        {company.tagline && <Text size="2" color="gray">{company.tagline}</Text>}

        <Flex align="center" gap="4" wrap="wrap">
          <Text size="1" color="gray">{compactCount(company.followerCount)} followers</Text>
          <Text size="1" color="gray">{compactCount(company.employeeCount)} employees</Text>
          {company.locations[0] && (
            <Flex align="center" gap="1"><MapPin size={12} color="var(--gray-9)" /><Text size="1" color="gray">{company.locations[0]}</Text></Flex>
          )}
        </Flex>

        {company.industryTags.length > 0 && (
          <Flex gap="2" wrap="wrap">
            {company.industryTags.map((t) => <Badge key={t} color="gray" variant="soft" radius="full">{t}</Badge>)}
          </Flex>
        )}

        <Flex gap="2">
          <Button
            size="3"
            style={{ flex: 1 }}
            variant={company.isFollowing ? 'soft' : 'solid'}
            color={company.isFollowing ? 'gray' : undefined}
            disabled={follow.isPending}
            onClick={() => follow.mutate(!company.isFollowing)}
          >
            {company.isFollowing ? 'Following' : 'Follow'}
          </Button>
          {isMember && (
            <Button size="3" variant="soft" onClick={() => navigate(`/company/${id}/dashboard`)}>
              <DashboardIcon /> Dashboard
            </Button>
          )}
        </Flex>

        <Flex align="center" gap="5" pt="1" style={{ borderBottom: '1px solid var(--gray-4)', overflowX: 'auto' }} className="no-scrollbar">
          {TABS.map((t) => (
            <Text
              key={t}
              size="2"
              weight="bold"
              className="tap-target"
              onClick={() => setTab(t)}
              style={{
                color: tab === t ? 'var(--accent-9)' : 'var(--gray-11)',
                paddingBottom: 8,
                borderBottom: tab === t ? '2px solid var(--accent-9)' : '2px solid transparent',
                flexShrink: 0,
                whiteSpace: 'nowrap',
              }}
            >
              {t}
            </Text>
          ))}
        </Flex>

        <Box pt="2">
          <QueryBoundary key={`${id}-${tab}`}>
            {tab === 'Overview' && <OverviewTab id={id} />}
            {tab === 'Jobs' && <JobsTab id={id} />}
            {tab === 'People' && <PeopleTab id={id} />}
            {tab === 'About' && <AboutTab id={id} />}
          </QueryBoundary>
        </Box>
      </Flex>
    </Flex>
  )
}

export default function CompanyScreen() {
  const { id } = useParams()
  const navigate = useNavigate()
  return (
    <PhoneShell>
      <QueryBoundary
        key={id}
        fallback={(err, retry) => (
          <Flex direction="column" align="center" justify="center" style={{ flex: 1 }} gap="3">
            <Text color="gray">{err?.message || 'Company not found.'}</Text>
            <Button onClick={() => navigate('/home')}>Back to Home</Button>
            <Button variant="soft" onClick={retry}>Retry</Button>
          </Flex>
        )}
      >
        <CompanyView id={id} />
      </QueryBoundary>
    </PhoneShell>
  )
}
