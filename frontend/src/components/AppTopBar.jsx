import { NavLink, useNavigate } from 'react-router-dom'
import { DropdownMenu } from '@radix-ui/themes'
import { Home, FolderOpen, BriefcaseBusiness, Users, MessageSquare, Bell, Search, Plus } from 'lucide-react'
import Logo from './Logo.jsx'
import Avatar from './Avatar.jsx'
import { useAuth } from '../state/AuthProvider.jsx'
import { useSocketEvent } from '../realtime/SocketProvider.jsx'
import { useTotalUnreadMessages } from '../services/messages.hooks.js'
import { useNotificationCount } from '../services/notifications.hooks.js'

const LINKS = [
  { to: '/home', label: 'Home', icon: Home },
  { to: '/work', label: 'Work', icon: FolderOpen },
  { to: '/jobs', label: 'Jobs', icon: BriefcaseBusiness },
  { to: '/community', label: 'Communities', icon: Users },
  { to: '/messages', label: 'Messages', icon: MessageSquare, badge: 'messages' },
  { to: '/notifications', label: 'Notifications', icon: Bell, badge: 'notifications' },
]

function Badge({ count }) {
  if (!count) return null
  return <span className="topbar-badge" aria-hidden="true">{count > 99 ? '99+' : count}</span>
}

/** Desktop and tablet navigation. Phone widths use BottomNav instead. */
export default function AppTopBar() {
  const navigate = useNavigate()
  const { user, signOut } = useAuth()
  const unread = {
    messages: useTotalUnreadMessages(useSocketEvent),
    notifications: useNotificationCount(useSocketEvent),
  }
  const name = [user?.firstName, user?.lastName].filter(Boolean).join(' ') || user?.username || 'You'

  return (
    <header className="topbar">
      <div className="topbar-inner">
        <NavLink to="/home" className="topbar-brand" aria-label="Vinden home">
          <Logo size={28} wordmark />
        </NavLink>
        <button type="button" className="topbar-search" onClick={() => navigate('/search')}>
          <Search size={15} aria-hidden="true" />
          <span>Search people, work, jobs</span>
        </button>
        <nav className="topbar-nav" aria-label="Main">
          {LINKS.map(({ to, label, icon: Icon, badge }) => {
            const count = badge ? unread[badge] : 0
            return (
              <NavLink
                key={to}
                to={to}
                aria-label={count ? `${label}, ${count} unread` : label}
                className={({ isActive }) => `topbar-link${isActive ? ' is-active' : ''}`}
              >
                <Icon size={19} strokeWidth={1.8} aria-hidden="true" />
                <span>{label}</span>
                {badge && <Badge count={count} />}
              </NavLink>
            )
          })}
        </nav>
        <div className="topbar-actions">
          <DropdownMenu.Root>
            <DropdownMenu.Trigger>
              <button type="button" className="topbar-create">
                <Plus size={15} aria-hidden="true" /> Create
              </button>
            </DropdownMenu.Trigger>
            <DropdownMenu.Content align="end" size="1">
              <DropdownMenu.Item onSelect={() => navigate('/posts/new')}>Post</DropdownMenu.Item>
              <DropdownMenu.Item onSelect={() => navigate('/work/new')}>Work item</DropdownMenu.Item>
              <DropdownMenu.Separator />
              <DropdownMenu.Item onSelect={() => navigate('/community/new')}>Community</DropdownMenu.Item>
              <DropdownMenu.Item onSelect={() => navigate('/company/new')}>Company page</DropdownMenu.Item>
            </DropdownMenu.Content>
          </DropdownMenu.Root>
          <DropdownMenu.Root>
            <DropdownMenu.Trigger>
              <button type="button" className="topbar-avatar" aria-label="Account menu">
                <Avatar user={user} size={30} />
              </button>
            </DropdownMenu.Trigger>
            <DropdownMenu.Content align="end" size="1">
              <DropdownMenu.Label>{name}</DropdownMenu.Label>
              <DropdownMenu.Item onSelect={() => navigate('/profile')}>View profile</DropdownMenu.Item>
              <DropdownMenu.Item onSelect={() => navigate('/connections')}>Connections</DropdownMenu.Item>
              <DropdownMenu.Item onSelect={() => navigate('/work/analytics')}>Work analytics</DropdownMenu.Item>
              <DropdownMenu.Item onSelect={() => navigate('/settings')}>Settings</DropdownMenu.Item>
              <DropdownMenu.Separator />
              <DropdownMenu.Item onSelect={signOut}>Sign out</DropdownMenu.Item>
            </DropdownMenu.Content>
          </DropdownMenu.Root>
        </div>
      </div>
    </header>
  )
}
