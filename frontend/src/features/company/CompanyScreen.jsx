import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Flex, Text, Heading, Box, IconButton, Button } from '@radix-ui/themes'
import { ArrowLeftIcon, MagnifyingGlassIcon, CheckCircledIcon, LinkedInLogoIcon, TwitterLogoIcon, InstagramLogoIcon, DashboardIcon } from '@radix-ui/react-icons'
import { MapPin, Globe } from 'lucide-react'
import PhoneShell from '../../components/PhoneShell.jsx'
import PersonRow from '../../components/PersonRow.jsx'
import JobCard from '../../components/JobCard.jsx'
import PostCard from '../../components/PostCard.jsx'
import { COMPANY_TABS, getCompanyById, getJobsByCompanyId } from '../../data/companiesData.js'
import { getPostById } from '../../data/feedData.js'
import { getWorkPostById } from '../../data/workData.js'
import WorkPostCard from '../../components/WorkPostCard.jsx'

function OverviewTab({ company, navigate }) {
  const posts = (company.postIds || []).map(getPostById).filter(Boolean)
  const blogs = (company.blogIds || []).map(getWorkPostById).filter(Boolean)

  return (
    <Flex direction="column" gap="5" pt="4" pb="4">
      {company.highlights?.length > 0 && (
        <Flex direction="column" gap="3">
          <Flex align="center" justify="between">
            <Heading size="4">Highlights</Heading>
            <Text size="2" color="accent">View All</Text>
          </Flex>
          <Flex gap="3" style={{ overflowX: 'auto' }}>
            {company.highlights.map((h) => (
              <Box key={h.id} style={{ width: 160, height: 130, borderRadius: 'var(--radius-3)', background: h.image, flexShrink: 0 }} />
            ))}
          </Flex>
        </Flex>
      )}

      {posts.length > 0 && (
        <Flex direction="column">
          <Heading size="4" mb="2">Posts</Heading>
          {posts.map((p) => (
            <PostCard key={p.id} post={p} onOpen={(id) => navigate(`/posts/${id}`)} />
          ))}
        </Flex>
      )}

      {blogs.length > 0 && (
        <Flex direction="column" gap="3">
          <Heading size="4">Blogs</Heading>
          {blogs.map((b) => (
            <WorkPostCard key={b.id} post={b} onOpen={() => navigate(`/work/${b.id}`)} />
          ))}
        </Flex>
      )}

      {company.community && (
        <Flex direction="column" gap="3">
          <Flex align="center" justify="between">
            <Heading size="4">Community</Heading>
            <Text size="2" color="accent">View All</Text>
          </Flex>
          <Box style={{ border: '1px solid var(--gray-5)', borderRadius: 'var(--radius-4)', padding: 16 }}>
            <Text size="4" weight="bold" style={{ display: 'block', marginBottom: 6 }}>{company.community.name}</Text>
            <Text size="2" color="gray" style={{ display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden', marginBottom: 8 }}>
              {company.community.description}
            </Text>
            <Text size="1" color="gray">{company.community.members}</Text>
          </Box>
        </Flex>
      )}

      {company.eventPreview && (
        <Flex direction="column" gap="3">
          <Flex align="center" justify="between">
            <Heading size="4">Events</Heading>
            <Text size="2" color="accent">View All</Text>
          </Flex>
          <Box style={{ border: '1px solid var(--gray-5)', borderRadius: 'var(--radius-4)', padding: 20, background: 'var(--accent-2)' }}>
            <Text size="2" color="gray" style={{ display: 'block', marginBottom: 8 }}>{company.eventPreview.dateLabel}</Text>
            <Text size="5" weight="bold">{company.eventPreview.title}</Text>
          </Box>
        </Flex>
      )}
    </Flex>
  )
}

function PeopleTab({ company }) {
  return (
    <Flex direction="column" gap="3" pt="4" pb="4">
      <Heading size="4">People You May Know</Heading>
      <Flex direction="column">
        {company.people.map((p) => (
          <PersonRow key={p.id} person={{ ...p, role: p.role }} />
        ))}
      </Flex>
    </Flex>
  )
}

function JobsTab({ company, navigate }) {
  const jobs = getJobsByCompanyId(company.id)
  return (
    <Flex direction="column" gap="3" pt="4" pb="4">
      <Heading size="4">Jobs</Heading>
      {jobs.length === 0 ? (
        <Text size="2" color="gray">No open roles right now.</Text>
      ) : (
        <Flex direction="column">
          {jobs.map((job) => (
            <JobCard key={job.id} job={job} saved={false} onToggleSave={() => {}} onOpen={() => navigate(`/jobs/${job.id}`)} />
          ))}
        </Flex>
      )}
    </Flex>
  )
}

function CultureTab({ company }) {
  return (
    <Flex direction="column" gap="5" pt="4" pb="4">
      <Text size="2" color="gray">{company.about}</Text>

      <Flex direction="column" gap="2">
        <Heading size="4">Culture</Heading>
        <Text size="2" color="gray">{company.culture}</Text>
        <Box mt="1" style={{ height: 140, borderRadius: 'var(--radius-3)', background: company.cultureImage }} />
      </Flex>

      <Flex direction="column" gap="2">
        <Heading size="4">Website</Heading>
        <Flex align="center" gap="2">
          <Globe size={16} style={{ color: 'var(--gray-10)' }} />
          <Text size="2" style={{ color: 'var(--accent-9)' }}>{company.website}</Text>
        </Flex>
      </Flex>

      <Flex direction="column" gap="2">
        <Heading size="4">Social Links</Heading>
        <Flex align="center" gap="3">
          <LinkedInLogoIcon width="20" height="20" style={{ color: 'var(--gray-11)' }} />
          <TwitterLogoIcon width="20" height="20" style={{ color: 'var(--gray-11)' }} />
          <InstagramLogoIcon width="20" height="20" style={{ color: 'var(--gray-11)' }} />
        </Flex>
      </Flex>

      <Flex direction="column" gap="2">
        <Heading size="4">Locations</Heading>
        <Box style={{ height: 100, borderRadius: 'var(--radius-3)', background: 'var(--gray-4)' }} />
        <Flex gap="3" wrap="wrap">
          {company.locations.map((l) => (
            <Flex key={l} align="center" gap="1">
              <MapPin size={14} style={{ color: 'var(--gray-10)' }} />
              <Text size="1" color="gray">{l}</Text>
            </Flex>
          ))}
        </Flex>
      </Flex>
    </Flex>
  )
}

export default function CompanyScreen() {
  const navigate = useNavigate()
  const { id } = useParams()
  const company = getCompanyById(id)
  const [tab, setTab] = useState('Overview')
  const [following, setFollowing] = useState(true)

  if (!company) {
    return (
      <PhoneShell>
        <Flex direction="column" align="center" justify="center" style={{ flex: 1 }} gap="3">
          <Text color="gray">Company not found.</Text>
          <Button onClick={() => navigate('/jobs')}>Back to Jobs</Button>
        </Flex>
      </PhoneShell>
    )
  }

  return (
    <PhoneShell>
      <Flex direction="column" pb="6">
        <Flex align="center" justify="between" px="5" py="3" flexShrink="0">
          <IconButton variant="ghost" color="gray" onClick={() => navigate(-1)} aria-label="Back">
            <ArrowLeftIcon width="20" height="20" />
          </IconButton>
          <Text size="3" weight="medium">{company.name}</Text>
          <Flex align="center" gap="1">
            {company.isOwner && (
              <IconButton variant="ghost" color="gray" onClick={() => navigate(`/company/${company.id}/dashboard`)} aria-label="Manage company">
                <DashboardIcon width="18" height="18" />
              </IconButton>
            )}
            <IconButton variant="ghost" color="gray" aria-label="Search">
              <MagnifyingGlassIcon width="18" height="18" />
            </IconButton>
          </Flex>
        </Flex>

        <Flex direction="column" px="5" gap="3">
          <Flex align="center" gap="3">
            <Box style={{ width: 56, height: 56, borderRadius: 'var(--radius-3)', background: company.logo, flexShrink: 0 }} />
            <Box style={{ minWidth: 0 }}>
              <Flex align="center" gap="1">
                <Heading size="5">{company.name}</Heading>
                {company.verified && <CheckCircledIcon style={{ color: 'var(--blue-9)' }} />}
              </Flex>
              <Text size="2" color="gray" style={{ display: 'block' }}>{company.tagline}</Text>
              <Text size="1" color="gray">{company.location}</Text>
            </Box>
          </Flex>

          <Flex align="center" gap="4">
            <Text size="2" color="gray">{company.followersLabel}</Text>
            <Text size="2" color="gray">{company.employeesLabel}</Text>
          </Flex>

          <Flex align="center" gap="3">
            <Button size="2" variant={following ? 'outline' : 'solid'} onClick={() => setFollowing((f) => !f)} style={{ flex: 1 }}>
              {following ? 'Following' : 'Follow'}
            </Button>
            <Button size="2" variant="soft" color="gray" style={{ flex: 1 }} onClick={() => setTab('Jobs')}>
              Jobs
            </Button>
          </Flex>

          <Flex align="center" gap="5" pt="1" style={{ borderBottom: '1px solid var(--gray-4)' }}>
            {COMPANY_TABS.map((t) => (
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
                }}
              >
                {t}
              </Text>
            ))}
          </Flex>

          {tab === 'Overview' && <OverviewTab company={company} navigate={navigate} />}
          {tab === 'People' && <PeopleTab company={company} />}
          {tab === 'Jobs' && <JobsTab company={company} navigate={navigate} />}
          {tab === 'Culture' && <CultureTab company={company} />}
        </Flex>
      </Flex>
    </PhoneShell>
  )
}
