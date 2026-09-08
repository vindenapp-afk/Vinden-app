import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Flex, Heading, IconButton, Text } from '@radix-ui/themes'
import { ArrowLeftIcon, CalendarIcon } from '@radix-ui/react-icons'
import PhoneShell from '../../components/PhoneShell.jsx'
import NotificationCard from '../../components/NotificationCard.jsx'
import Chip from '../../components/Chip.jsx'
import { NOTIFICATION_TABS, NOTIFICATIONS } from '../../data/notificationsData.js'

export default function NotificationsScreen() {
  const navigate = useNavigate()
  const [tab, setTab] = useState('All')
  const [notifications, setNotifications] = useState(() => NOTIFICATIONS.map((n) => ({ ...n, read: false })))

  const filtered = tab === 'All' ? notifications : notifications.filter((n) => n.category === tab)

  const markAsRead = (id) => setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)))
  const deleteNotification = (id) => setNotifications((prev) => prev.filter((n) => n.id !== id))

  return (
    <PhoneShell>
      <Flex direction="column" pt="1" gap="4" pb="6">
        <Flex align="center" justify="between" px="5">
          <Flex align="center" gap="3">
            <IconButton variant="ghost" color="gray" onClick={() => navigate(-1)} aria-label="Back">
              <ArrowLeftIcon width="20" height="20" />
            </IconButton>
            <Heading size="5">Notifications</Heading>
          </Flex>
          <IconButton variant="ghost" color="gray" aria-label="Filter by date">
            <CalendarIcon width="18" height="18" />
          </IconButton>
        </Flex>

        <Flex gap="2" px="5" style={{ overflowX: 'auto' }} className="no-scrollbar">
          {NOTIFICATION_TABS.map((t) => (
            <Chip key={t} label={t} selected={tab === t} onClick={() => setTab(t)} />
          ))}
        </Flex>

        {filtered.length === 0 ? (
          <Flex direction="column" align="center" justify="center" py="8" px="5">
            <Text size="2" color="gray">
              Nothing here yet.
            </Text>
          </Flex>
        ) : (
          <Flex direction="column" px="5">
            {filtered.map((n) => (
              <NotificationCard
                key={n.id}
                notification={n}
                onMarkAsRead={() => markAsRead(n.id)}
                onDelete={() => deleteNotification(n.id)}
              />
            ))}
          </Flex>
        )}
      </Flex>
    </PhoneShell>
  )
}
