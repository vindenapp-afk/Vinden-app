import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Flex, Heading, IconButton, Text, DropdownMenu, Button } from '@radix-ui/themes'
import { ArrowLeftIcon, CalendarIcon } from '@radix-ui/react-icons'
import PhoneShell from '../../components/PhoneShell.jsx'
import NotificationCard from '../../components/NotificationCard.jsx'
import Chip from '../../components/Chip.jsx'
import QueryBoundary from '../../components/QueryBoundary.jsx'
import { useNotificationList, useMarkNotificationsRead } from '../../services/notifications.hooks.js'
import { NOTIF_CATEGORIES, DATE_PRESETS, notificationRoute } from '../../services/notifications.js'
import { useSocketEvent } from '../../realtime/SocketProvider.jsx'
import { goBack } from '../../utils/goBack.js'

const TABS = [{ key: 'all', label: 'All' }, ...NOTIF_CATEGORIES]

function List({ category, datePreset }) {
  const navigate = useNavigate()
  const { data, hasNextPage, fetchNextPage, isFetchingNextPage } = useNotificationList({
    category: category === 'all' ? undefined : category,
    datePreset,
  }, useSocketEvent)
  const markRead = useMarkNotificationsRead()

  if (data.notifications.length === 0) {
    return (
      <Flex direction="column" align="center" justify="center" py="8" px="5">
        <Text size="2" color="gray">Nothing here yet.</Text>
      </Flex>
    )
  }

  return (
    <Flex direction="column" px="5">
      {data.notifications.map((n) => (
        <NotificationCard
          key={n.id}
          notification={n}
          onMarkAsRead={() => markRead.mutate(n.id)}
          onDelete={() => markRead.mutate(n.id)}
          onOpen={() => {
            const route = notificationRoute(n)
            if (!n.read) markRead.mutate(n.id)
            if (route) navigate(route)
          }}
        />
      ))}
      {hasNextPage && (
        <Flex justify="center" py="4">
          <Button size="2" variant="soft" disabled={isFetchingNextPage} onClick={() => fetchNextPage()}>
            {isFetchingNextPage ? 'Loading…' : 'Load more'}
          </Button>
        </Flex>
      )}
    </Flex>
  )
}

export default function NotificationsScreen() {
  const navigate = useNavigate()
  const [tab, setTab] = useState('all')
  const [datePreset, setDatePreset] = useState('all')
  const presetLabel = DATE_PRESETS.find((p) => p.key === datePreset)?.label

  return (
    <PhoneShell>
      <Flex direction="column" pt="1" gap="4" pb="6">
        <Flex align="center" justify="between" px="5">
          <Flex align="center" gap="3">
            <IconButton variant="ghost" color="gray" onClick={() => goBack(navigate)} aria-label="Back">
              <ArrowLeftIcon width="20" height="20" />
            </IconButton>
            <Heading size="5">Notifications</Heading>
          </Flex>
          <DropdownMenu.Root>
            <DropdownMenu.Trigger>
              <IconButton variant={datePreset !== 'all' ? 'soft' : 'ghost'} color={datePreset !== 'all' ? 'accent' : 'gray'} aria-label="Filter by date">
                <CalendarIcon width="18" height="18" />
              </IconButton>
            </DropdownMenu.Trigger>
            <DropdownMenu.Content align="end">
              {DATE_PRESETS.map((p) => (
                <DropdownMenu.Item key={p.key} onClick={() => setDatePreset(p.key)}>
                  {p.key === datePreset ? '• ' : ''}{p.label}
                </DropdownMenu.Item>
              ))}
            </DropdownMenu.Content>
          </DropdownMenu.Root>
        </Flex>

        <Flex gap="2" px="5" style={{ overflowX: 'auto' }} className="no-scrollbar">
          {TABS.map((t) => (
            <Chip key={t.key} label={t.label} selected={tab === t.key} onClick={() => setTab(t.key)} />
          ))}
        </Flex>

        {datePreset !== 'all' && (
          <Text size="1" color="gray" px="5" style={{ marginTop: -8 }}>Showing: {presetLabel}</Text>
        )}

        <QueryBoundary key={`${tab}-${datePreset}`}>
          <List category={tab} datePreset={datePreset} />
        </QueryBoundary>
      </Flex>
    </PhoneShell>
  )
}
