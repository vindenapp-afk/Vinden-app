import { NavLink } from 'react-router-dom'
import { Home, Users, CalendarDays, BriefcaseBusiness, Search, Bell, MessageCircle, UserRound, Settings, Plus, ArrowUpRight, FolderOpen } from 'lucide-react'
import Logo from './Logo.jsx'

const links = [
  ['/home', 'Home', Home], ['/community', 'Community', Users],
  ['/events', 'Events', CalendarDays], ['/work', 'Work', FolderOpen],
  ['/jobs', 'Jobs', BriefcaseBusiness], ['/messages', 'Messages', MessageCircle],
  ['/notifications', 'Notifications', Bell], ['/search', 'Search', Search],
]

export default function DesktopNav() {
  return <aside className="desktop-sidebar">
    <NavLink to="/home" className="desktop-brand" aria-label="Vinden home"><Logo size={44} wordmark /></NavLink>
    <nav aria-label="Desktop navigation">
      {links.map(([to, label, Icon]) => <NavLink key={to} to={to} className={({ isActive }) => `desktop-nav-link${isActive ? ' is-active' : ''}`}>
        <Icon size={21} strokeWidth={1.7} /><span>{label}</span>
      </NavLink>)}
    </nav>
    <NavLink to="/posts/new" className="desktop-create"><Plus size={19} />Create a post</NavLink>
    <div className="desktop-journey"><span className="journey-eyebrow">YOUR NEXT CHAPTER</span><p>Show what<br />you’re becoming.</p><NavLink to="/work/new">Share your work <ArrowUpRight size={16} /></NavLink></div>
    <nav className="desktop-account" aria-label="Your account">
      <NavLink to="/profile" className="desktop-nav-link"><UserRound size={20} />My profile</NavLink>
      <NavLink to="/settings" className="desktop-nav-link"><Settings size={20} />Settings</NavLink>
    </nav>
  </aside>
}
