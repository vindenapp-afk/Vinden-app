import { Flex, Text } from '@radix-ui/themes'
import { HomeIcon, PersonIcon, CalendarIcon } from '@radix-ui/react-icons'
import { Briefcase, Layers } from 'lucide-react'
import { useNavigate, useLocation } from 'react-router-dom'

// Figma's bottom tab bar has 5 tabs: Home, Community, Events, Work (the
// "show your work" portfolio/vouching feed) and Jobs (a separate, still
// unbuilt section) — confirmed by inspecting the nav bar on both the Home
// and Work frames, which both render all 5 tabs.
const TABS = [
  { id: 'home', label: 'Home', path: '/home', render: (color) => <HomeIcon width="20" height="20" style={{ color }} /> },
  { id: 'community', label: 'Community', path: '/community', render: (color) => <PersonIcon width="20" height="20" style={{ color }} /> },
  { id: 'events', label: 'Events', path: '/events', render: (color) => <CalendarIcon width="20" height="20" style={{ color }} /> },
  { id: 'work', label: 'Work', path: '/work', render: (color) => <Layers size={20} color={color} /> },
  { id: 'jobs', label: 'Jobs', path: '/jobs', render: (color) => <Briefcase size={20} color={color} /> },
]

export default function BottomNav() {
  const navigate = useNavigate()
  const { pathname } = useLocation()

  return (
    <Flex
      flexShrink="0"
      justify="between"
      px="4"
      pt="2"
      pb="1"
      role="navigation"
      aria-label="Primary"
      style={{ borderTop: '1px solid var(--gray-4)' }}
    >
      {TABS.map(({ id, label, path, render }) => {
        const active = pathname === path || pathname.startsWith(`${path}/`)
        const color = active ? 'var(--accent-9)' : 'var(--gray-11)'
        return (
          <Flex
            key={id}
            direction="column"
            align="center"
            gap="1"
            className="tap-target"
            onClick={() => navigate(path)}
            style={{ flex: 1 }}
          >
            {render(color)}
            <Text size="1" weight={active ? 'medium' : 'regular'} style={{ color }}>
              {label}
            </Text>
          </Flex>
        )
      })}
    </Flex>
  )
}
