import { useNavigate } from 'react-router-dom'
import { Button, Text } from '@radix-ui/themes'
import { FolderOpen, BriefcaseBusiness, BarChart3 } from 'lucide-react'
import Avatar from './Avatar.jsx'
import QueryBoundary from './QueryBoundary.jsx'
import { useAuth } from '../state/AuthProvider.jsx'
import { useProfile } from '../services/profile.hooks.js'
import { useJobFeed } from '../services/jobs.hooks.js'

function ProfileSummary({ username }) {
  const navigate = useNavigate()
  const { data } = useProfile(username)
  const u = data.user
  const name = [u.firstName, u.lastName].filter(Boolean).join(' ') || u.username
  return (
    <section className="panel" aria-label="Your profile">
      <div style={{ height: 44, background: 'linear-gradient(90deg, #e8eefb, #f1f5f9)', borderRadius: 'var(--r-3) var(--r-3) 0 0' }} />
      <div className="panel-pad" style={{ paddingTop: 0 }}>
        <div style={{ marginTop: -22, marginBottom: 8, display: 'inline-flex', borderRadius: '50%', border: '2px solid var(--surface)' }}>
          <Avatar user={u} size={48} />
        </div>
        <button type="button" onClick={() => navigate('/profile')} style={{ display: 'block', border: 0, padding: 0, background: 'none', cursor: 'pointer', textAlign: 'left', font: 'inherit' }}>
          <Text as="div" size="3" weight="bold" style={{ color: 'var(--ink)' }}>{name}</Text>
        </button>
        {u.headline && <Text as="div" size="1" className="muted" style={{ marginTop: 2 }}>{u.headline}</Text>}
        <hr className="divider" style={{ margin: '12px -16px' }} />
        <button type="button" onClick={() => navigate('/connections')} style={{ display: 'flex', justifyContent: 'space-between', width: '100%', border: 0, padding: 0, background: 'none', cursor: 'pointer', font: 'inherit' }}>
          <span className="stat-label">Connections</span>
          <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--accent)' }}>{u.connectionCount ?? 0}</span>
        </button>
      </div>
    </section>
  )
}

function SuggestedJobs() {
  const navigate = useNavigate()
  const { data } = useJobFeed()
  const jobs = (data.recommendations.length ? data.recommendations : data.jobs).slice(0, 4)
  if (jobs.length === 0) return null
  return (
    <section className="panel panel-pad" aria-labelledby="rail-jobs">
      <h2 id="rail-jobs" className="panel-title">Jobs for you</h2>
      {jobs.map((j) => (
        <button
          key={j.id}
          type="button"
          className="panel-row"
          onClick={() => navigate(`/jobs/${j.id}`)}
          style={{ width: '100%', border: 0, borderTop: '1px solid var(--line)', background: 'none', cursor: 'pointer', textAlign: 'left', font: 'inherit' }}
        >
          <Avatar src={j.company.logoUrl} name={j.company.name} id={j.company.id ?? j.id} size={32} square />
          <span style={{ minWidth: 0 }}>
            <Text as="div" size="2" weight="medium" style={{ color: 'var(--ink)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{j.title}</Text>
            <Text as="div" size="1" className="muted" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{j.company.name} · {j.location}</Text>
          </span>
        </button>
      ))}
      <Button size="1" variant="ghost" style={{ marginTop: 6 }} onClick={() => navigate('/jobs')}>See all jobs</Button>
    </section>
  )
}

function QuickLinks() {
  const navigate = useNavigate()
  const items = [
    { label: 'Add work', hint: 'Show proof of what you built', icon: FolderOpen, to: '/work/new' },
    { label: 'Work analytics', hint: 'Views, vouches and interest', icon: BarChart3, to: '/work/analytics' },
    { label: 'Job preferences', hint: 'Tune your matches', icon: BriefcaseBusiness, to: '/jobs/preferences' },
  ]
  return (
    <section className="panel panel-pad" aria-labelledby="rail-shortcuts">
      <h2 id="rail-shortcuts" className="panel-title">Shortcuts</h2>
      {items.map(({ label, hint, icon: Icon, to }) => (
        <button key={to} type="button" className="panel-row" onClick={() => navigate(to)}
          style={{ width: '100%', border: 0, borderTop: '1px solid var(--line)', background: 'none', cursor: 'pointer', textAlign: 'left', font: 'inherit' }}>
          <span style={{ width: 28, height: 28, borderRadius: 'var(--r-2)', background: 'var(--accent-soft)', color: 'var(--accent)', display: 'grid', placeItems: 'center', flexShrink: 0 }}>
            <Icon size={15} aria-hidden="true" />
          </span>
          <span>
            <Text as="div" size="2" weight="medium" style={{ color: 'var(--ink)' }}>{label}</Text>
            <Text as="div" size="1" className="muted">{hint}</Text>
          </span>
        </button>
      ))}
    </section>
  )
}

/** Right rail for the home feed (desktop only). Each block loads independently. */
export default function HomeRail() {
  const { user } = useAuth()
  return (
    <>
      {user?.username && (
        <QueryBoundary pending={<div className="panel" style={{ height: 150 }} />} fallback={() => null}>
          <ProfileSummary username={user.username} />
        </QueryBoundary>
      )}
      <QuickLinks />
      <QueryBoundary pending={null} fallback={() => null}>
        <SuggestedJobs />
      </QueryBoundary>
      <Text as="p" size="1" className="muted" style={{ margin: '4px 4px 0' }}>Vinden · proof of work, not claims</Text>
    </>
  )
}
