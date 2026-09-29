import { useState } from 'react'
import { Alert, FlatList, Pressable, ScrollView } from 'react-native'
import { router } from 'expo-router'
import { Box, Text, IconButton, Tag, Button } from '@hatch/ui'
import { QueryBoundary } from '../../components/QueryBoundary'
import { useNotificationList, useMarkNotificationsRead } from '../../services/notifications.hooks'
import { NOTIF_CATEGORIES, DATE_PRESETS, notificationRoute } from '../../services/notifications'
import { useSocketEvent } from '../../realtime/SocketProvider'

const TABS = [{ key: 'all', label: 'All' }, ...NOTIF_CATEGORIES]

// Port of frontend/src/features/home/NotificationsScreen.jsx — drops the
// rich community/post/event preview cards (`NotificationCard`'s `preview`
// prop), since the real API mapper (`mapNotification`) never populates one;
// that richer UI only ever rendered against mock data on web.
function NotificationRow({ notification, onMarkAsRead, onOpen }: { notification: any; onMarkAsRead: () => void; onOpen: () => void }) {
  const openMenu = () => {
    Alert.alert('Notification', undefined, [
      { text: 'Mark as read', onPress: onMarkAsRead },
      { text: 'Report', style: 'destructive' },
      { text: 'Cancel', style: 'cancel' },
    ])
  }

  return (
    <Pressable onPress={onOpen}>
      <Box flexDirection="row" alignItems="flex-start" justifyContent="space-between" gap={3} paddingVertical={4} borderBottomWidth={1} style={{ borderColor: 'rgba(0,0,0,0.06)', opacity: notification.read ? 0.6 : 1 }}>
        <Box flex={1} style={{ minWidth: 0 }}>
          <Text variant="body">{notification.segments.map((s: any) => s.text).join('')}</Text>
          <Text variant="caption" color="textMuted" style={{ marginTop: 4 }}>{notification.time}</Text>
        </Box>
        <IconButton name="more" size={1} accessibilityLabel="More" variant="ghost" color="neutral" onPress={openMenu} />
      </Box>
    </Pressable>
  )
}

function List({ category, datePreset }: { category: string; datePreset: string }) {
  const { data, hasNextPage, fetchNextPage, isFetchingNextPage } = useNotificationList(
    { category: category === 'all' ? undefined : category, datePreset },
    useSocketEvent,
  )
  const markRead = useMarkNotificationsRead()

  if (data.notifications.length === 0) {
    return (
      <Box alignItems="center" paddingVertical={9} paddingHorizontal={5}>
        <Text variant="body" color="textMuted">Nothing here yet.</Text>
      </Box>
    )
  }

  return (
    <FlatList
      data={data.notifications}
      keyExtractor={(n: any) => n.id}
      contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 24 }}
      renderItem={({ item }) => (
        <NotificationRow
          notification={item}
          onMarkAsRead={() => markRead.mutate(item.id)}
          onOpen={() => {
            const route = notificationRoute(item)
            if (!item.read) markRead.mutate(item.id)
            if (route) router.push(route as any)
          }}
        />
      )}
      ListFooterComponent={
        hasNextPage ? (
          <Box alignItems="center" paddingTop={4}>
            <Button size={2} variant="soft" color="neutral" disabled={isFetchingNextPage} onPress={() => fetchNextPage()}>
              {isFetchingNextPage ? 'Loading…' : 'Load more'}
            </Button>
          </Box>
        ) : null
      }
    />
  )
}

export default function NotificationsScreen() {
  const [tab, setTab] = useState('all')
  const [datePreset, setDatePreset] = useState('all')
  const presetLabel = DATE_PRESETS.find((p) => p.key === datePreset)?.label

  const cycleDatePreset = () => {
    Alert.alert('Filter by date', undefined, [
      ...DATE_PRESETS.map((p) => ({ text: p.label, onPress: () => setDatePreset(p.key) })),
      { text: 'Cancel', style: 'cancel' as const },
    ])
  }

  return (
    <Box flex={1} backgroundColor="bg">
      <Box flexDirection="row" alignItems="center" justifyContent="space-between" paddingHorizontal={5} paddingVertical={3}>
        <Box flexDirection="row" alignItems="center" gap={3}>
          <IconButton name="arrowLeft" accessibilityLabel="Back" variant="ghost" color="neutral" onPress={() => router.back()} />
          <Text variant="heading">Notifications</Text>
        </Box>
        <IconButton name="calendar" accessibilityLabel="Filter by date" variant={datePreset !== 'all' ? 'soft' : 'ghost'} color={datePreset !== 'all' ? 'accent' : 'neutral'} onPress={cycleDatePreset} />
      </Box>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 20, gap: 8, marginBottom: 8 }}>
        {TABS.map((t) => (
          <Tag key={t.key} selected={tab === t.key} onPress={() => setTab(t.key)}>{t.label}</Tag>
        ))}
      </ScrollView>

      {datePreset !== 'all' ? (
        <Text variant="caption" color="textMuted" style={{ marginHorizontal: 20, marginBottom: 8 }}>Showing: {presetLabel}</Text>
      ) : null}

      <QueryBoundary key={`${tab}-${datePreset}`}>
        <List category={tab} datePreset={datePreset} />
      </QueryBoundary>
    </Box>
  )
}
