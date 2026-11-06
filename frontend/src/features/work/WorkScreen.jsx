import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Flex, Text, Heading, Button, Badge, TextField, Select } from '@radix-ui/themes'
import { CheckCircledIcon, ClockIcon } from '@radix-ui/react-icons'
import { Handshake, MessageSquare, Eye, BarChart3, Plus, Search, ShieldCheck } from 'lucide-react'
import Avatar from '../../components/Avatar.jsx'
import TabBar from '../../components/TabBar.jsx'
import PhoneShell from '../../components/PhoneShell.jsx'
import BottomNav from '../../components/BottomNav.jsx'
import Chip from '../../components/Chip.jsx'
import QueryBoundary from '../../components/QueryBoundary.jsx'
import { useWorkFeed, useWorkLibrary } from '../../services/works.hooks.js'
import { WORK_SCOPES, WORK_SORTS, formatWorkCount } from '../../services/works.js'
import { useAuth } from '../../state/AuthProvider.jsx'
import EmptyState from '../../components/EmptyState.jsx'
import emptyWork from '../../assets/illustrations/empty-work.png'

export function WorkCard({ work, onOpen }) {
  const intents = work.intents.filter((i) => i.active)
  return (
    <article className="work-card tap-target" onClick={onOpen} aria-label={`Open ${work.title}`}>
      <div className="work-card-cover" style={{ background: work.cover }}>
        {work.coverUrl && <img src={work.coverUrl} alt="" loading="lazy" />}
      </div>
      <div style={{ minWidth: 0, flex: 1 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          <span className="feed-card-type">{work.typeLabel || 'Work'}</span>
          {work.awaitingVerification ? (
            <Badge size="1" color="amber" variant="soft"><ClockIcon /> Awaiting verification</Badge>
          ) : work.workVerified ? (
            <Badge size="1" color="green" variant="soft">
              <CheckCircledIcon /> Verified{work.workScore != null ? ` · ${work.workScore}` : ''}
            </Badge>
          ) : null}
        </div>
        <Text as="div" size="3" weight="bold" style={{ color: 'var(--ink)', marginTop: 2, letterSpacing: '-0.01em' }}>{work.title}</Text>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 2, minWidth: 0 }}>
          <Avatar src={work.authorAvatarUrl} name={work.authorName} size={18} />
          <Text size="1" className="muted" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {work.authorName}{work.authorRole ? ` · ${work.authorRole}` : ''} · {work.dateLabel}
          </Text>
        </div>
        {work.summary && (
          <Text as="p" size="2" style={{ margin: '6px 0 0', color: 'var(--ink-2)', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
            {work.summary}
          </Text>
        )}
        {(work.skills.length > 0 || intents.length > 0) && (
          <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginTop: 8 }}>
            {intents.map((i) => <Badge key={i.label} size="1" color="blue" variant="soft">{i.label}</Badge>)}
            {work.skills.slice(0, 5).map((s) => <Chip key={s} label={s} selected={work.myVouchedSkills.includes(s)} />)}
          </div>
        )}
        <div className="work-card-stats">
          <span><Handshake size={13} aria-hidden="true" /> {formatWorkCount(work.vouchCount)} vouches</span>
          <span><MessageSquare size={13} aria-hidden="true" /> {formatWorkCount(work.commentCount)}</span>
          <span><Eye size={13} aria-hidden="true" /> {formatWorkCount(work.viewCount)} views</span>
        </div>
      </div>
    </article>
  )
}

function WorkFeed({ scope, sort, search }) {
  const navigate = useNavigate()
  const { data, hasNextPage, fetchNextPage, isFetchingNextPage } = useWorkFeed({ scope, sort })

  const works = data.works.filter((work) => `${work.title} ${work.authorName} ${work.skills.join(' ')}`.toLowerCase().includes(search.trim().toLowerCase()))
  if (data.isEmpty || works.length === 0) {
    return (
      <>
      <EmptyState image={emptyWork} title={search.trim() ? 'No work found' : scope === 'following' ? "You're not following anyone yet" : scope === 'communities' ? 'No community work yet' : 'Let’s find work that matches you'}
        action={scope === 'communities' ? 'Browse communities' : 'Add work'} onAction={() => navigate(scope === 'communities' ? '/community' : '/work/new')}>
          {search.trim() ? 'Try another title, person, or skill.' : scope === 'following'
            ? 'Follow people whose work you like and it will show up here.'
            : scope === 'communities'
              ? 'Join a community to see work its members share.'
              : 'Share what you’re building. Discover projects, find collaborators, and grow alongside your peers.'}
      </EmptyState>
      {hasNextPage && <Button variant="soft" disabled={isFetchingNextPage} onClick={() => fetchNextPage()}>Load more work</Button>}
      </>
    )
  }

  return (
    <div>
      {data.fallback && <Text as="p" size="1" color="gray" style={{ margin: 0, padding: '8px 16px', borderBottom: '1px solid var(--line)' }}>Showing popular work while we learn your interests.</Text>}
      {works.map((w) => (
        <WorkCard key={w.id} work={w} onOpen={() => navigate(`/work/${w.id}`)} />
      ))}
      {hasNextPage && (
        <Flex justify="center" py="3">
          <Button size="2" variant="soft" color="gray" disabled={isFetchingNextPage} onClick={() => fetchNextPage()}>
            {isFetchingNextPage ? 'Loading…' : 'Load more'}
          </Button>
        </Flex>
      )}
    </div>
  )
}

function WorkLibrary({ tab, username, search, onExplore }) {
  const navigate = useNavigate()
  const { data, hasNextPage, fetchNextPage, isFetchingNextPage } = useWorkLibrary(tab, username)
  const works = data.works.filter((work) => `${work.title} ${work.authorName} ${work.skills.join(' ')}`.toLowerCase().includes(search.trim().toLowerCase()))
  return <>
    {works.length ? <div>{works.map((work) => <WorkCard key={work.id} work={work} onOpen={() => navigate(`/work/${work.id}`)} />)}</div>
      : <EmptyState image={emptyWork} title={search.trim() ? 'No work found' : tab === 'mine' ? 'Show your work' : 'Your saved work'}
        action={tab === 'mine' ? 'Add work' : 'Explore work'} onAction={tab === 'mine' ? () => navigate('/work/new') : onExplore}>
        {search.trim() ? 'Try another title, person, or skill.' : tab === 'mine' ? 'Your portfolio starts here. Share your projects, case studies, and creative work. Let your skills speak louder than your résumé.' : 'Save inspiring projects and work you want to revisit. You’ll find them here.'}
      </EmptyState>}
    {hasNextPage && <Flex justify="center" pb="5"><Button variant="soft" disabled={isFetchingNextPage} onClick={() => fetchNextPage()}>{isFetchingNextPage ? 'Loading…' : 'Load more'}</Button></Flex>}
  </>
}

function WorkRail() {
  const navigate = useNavigate()
  return (
    <>
      <section className="panel panel-pad" aria-labelledby="work-rail-verify">
        <h2 id="work-rail-verify" className="panel-title" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <ShieldCheck size={15} aria-hidden="true" style={{ color: 'var(--success)' }} /> How verification works
        </h2>
        <Text as="p" size="1" className="muted" style={{ margin: 0, lineHeight: 1.6 }}>
          Link the source (repo, live site, design file or article). Vinden checks ownership and activity, scores the
          evidence, and publishes the work once it passes. Peers can then vouch for specific skills.
        </Text>
        <Button size="1" mt="3" onClick={() => navigate('/work/new')}><Plus size={13} /> Add work</Button>
      </section>
      <section className="panel panel-pad">
        <h2 className="panel-title">Your analytics</h2>
        <Text as="p" size="1" className="muted" style={{ margin: '0 0 10px' }}>Views, vouches and recruiter interest on your work.</Text>
        <Button size="1" variant="soft" color="gray" onClick={() => navigate('/work/analytics')}><BarChart3 size={13} /> Open analytics</Button>
      </section>
    </>
  )
}

export default function WorkScreen() {
  const navigate = useNavigate()
  const { user } = useAuth()
  const [tab, setTab] = useState('discover')
  const [search, setSearch] = useState('')
  const [scope, setScope] = useState('discover')
  const [sort, setSort] = useState('recommended')

  return (
    <PhoneShell footer={<BottomNav />} rail={<WorkRail />}>
      <div className="screen-header" style={{ paddingLeft: 16 }}>
        <Heading as="h1" size="4" style={{ flex: 1 }}>Work</Heading>
        <Button size="1" variant="soft" color="gray" onClick={() => navigate('/work/analytics')}><BarChart3 size={13} /> Analytics</Button>
        <Button size="1" onClick={() => navigate('/work/new')}><Plus size={13} /> Add work</Button>
      </div>
      <TabBar
        tabs={[{ id: 'discover', label: 'Discover' }, { id: 'mine', label: 'My work' }, { id: 'saved', label: 'Saved' }]}
        value={tab}
        onChange={setTab}
        label="Work views"
        style={{ padding: '0 16px' }}
      />
      <Flex align="center" gap="2" px="4" py="2" wrap="wrap" style={{ borderBottom: '1px solid var(--line)' }}>
        <TextField.Root size="1" aria-label="Search work" placeholder="Search titles, people, or skills" value={search} onChange={(event) => setSearch(event.target.value)} style={{ flex: '1 1 200px' }}>
          <TextField.Slot><Search size={13} /></TextField.Slot>
        </TextField.Root>
        {tab === 'discover' && (
          <>
            <Select.Root size="1" value={scope} onValueChange={setScope}>
              <Select.Trigger aria-label="Source" variant="soft" color="gray" />
              <Select.Content>
                {WORK_SCOPES.map((s) => <Select.Item key={s.key} value={s.key}>{s.label}</Select.Item>)}
              </Select.Content>
            </Select.Root>
            <div style={{ display: 'flex', gap: 4 }} role="group" aria-label="Sort">
              {WORK_SORTS.map((s) => (
                <Chip key={s.key} label={s.label} selected={sort === s.key} onClick={() => setSort(s.key)} />
              ))}
            </div>
          </>
        )}
      </Flex>

      <QueryBoundary key={`${tab}-${scope}-${sort}`}>
        {tab === 'discover' ? <WorkFeed scope={scope} sort={sort} search={search} /> : <WorkLibrary tab={tab} username={user?.username || user?.id || ''} search={search} onExplore={() => setTab('discover')} />}
      </QueryBoundary>
    </PhoneShell>
  )
}
