import { Flex, Text } from '@radix-ui/themes'
import FIcon from './FIcon.jsx'
import { useNavigate, useLocation } from 'react-router-dom'

// Figma's bottom tab bar has 5 tabs: Home, Community, Events, Work (the
// "show your work" portfolio/vouching feed) and Jobs (a separate, still
// unbuilt section) — confirmed by inspecting the nav bar on both the Home
// and Work frames, which both render all 5 tabs.
const TABS = [
  { id: 'home', label: 'Home', path: '/home', icon: 'homeOutline', activeIcon: 'homeSolid' },
  { id: 'community', label: 'Community', path: '/community', icon: 'people', activeIcon: 'audience' },
  { id: 'events', label: 'Events', path: '/events', icon: 'events', activeIcon: 'eventsActive' },
  { id: 'work', label: 'Work', path: '/work', icon: 'briefcase', activeIcon: 'workActive' },
  { id: 'jobs', label: 'Jobs', path: '/jobs', icon: 'jobs', activeIcon: 'jobsActive' },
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
      {TABS.map(({ id, label, path, icon, activeIcon }) => {
        const active = pathname === path || pathname.startsWith(`${path}/`)
        // Icons keep the Figma colours (graphics need 3:1). The 12px label is
        // text and needs 4.5:1 on white: #2979ff / #8b8d98 measure 3.98 / 3.30,
        // so the label uses the nearest hues that clear AA (4.80 / 5.08).
        const color = active ? '#1565d8' : '#8b8d98'
        const labelColor = active ? '#1565d8' : '#6b6e7a'
        return (
          <Flex
            key={id}
            direction="column"
            align="center"
            gap="1"
            asChild
          >
            <button type="button" aria-current={active ? 'page' : undefined} onClick={() => navigate(path)} style={{ flex: 1, border: 0, background: 'transparent', padding: 0, minHeight: 44, cursor: 'pointer', font: 'inherit' }}>
            <FIcon name={active ? activeIcon : icon} size={24} color={color} />
            <Text size="1" weight={active ? 'medium' : 'regular'} style={{ color: labelColor }}>
              {label}
            </Text>
            </button>
          </Flex>
        )
      })}
    </Flex>
  )
}
