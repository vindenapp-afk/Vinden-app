import { useState } from 'react'
import { Image, Pressable, ScrollView } from 'react-native'
import { router } from 'expo-router'
import { Box, Text, Avatar, IconButton, Button, Tag, PostCard, Icon } from '@hatch/ui'
import { QueryBoundary, DefaultErrorState } from '../../components/QueryBoundary'
import { useAuth } from '../../state/AuthProvider'
import { useProfile, useProfilePosts, useTimeline } from '../../services/profile.hooks'
import { fullName, compactCount, dateRange, activitySentence, entityRoute, EMPLOYMENT_LABELS } from '../../services/profile'
import { useConnectionActions } from '../../services/connections.hooks'
import { avatarColorFor, timeAgo } from '../../services/feed'

const TABS = ['About', 'Posts', 'Activities'] as const
type Tab = (typeof TABS)[number]

function AboutTab({ user }: { user: any }) {
  const exp = user.experiences ?? []
  const edu = user.educations ?? []
  const skills: string[] = (user.skills ?? []).map((s: any) => (typeof s === 'string' ? s : s.skill)).filter(Boolean)

  return (
    <Box gap={5} paddingTop={4} paddingBottom={4}>
      {user.aboutMe ? (
        <Box gap={2}>
          <Text variant="title">About Me</Text>
          <Text variant="body" color="textMuted">{user.aboutMe}</Text>
        </Box>
      ) : null}

      <Box gap={3}>
        <Text variant="title">Experience</Text>
        {exp.length === 0 && <Text variant="body" color="textMuted">Nothing added yet.</Text>}
        {exp.map((e: any) => (
          <Box key={e.id} flexDirection="row" gap={3}>
            <Box width={36} height={36} borderRadius={3} style={{ backgroundColor: avatarColorFor(e.id) }} />
            <Box flex={1}>
              <Text variant="bodyStrong">{e.jobTitle}</Text>
              <Text variant="caption" color="textMuted">
                {[e.company, EMPLOYMENT_LABELS[e.employmentType]].filter(Boolean).join(' · ')}
              </Text>
              <Text variant="caption" color="textMuted">{dateRange(e.startDate, e.endDate, e.isCurrent)}</Text>
            </Box>
          </Box>
        ))}
      </Box>

      <Box gap={3}>
        <Text variant="title">Education</Text>
        {edu.length === 0 && <Text variant="body" color="textMuted">Nothing added yet.</Text>}
        {edu.map((e: any) => (
          <Box key={e.id} flexDirection="row" gap={3}>
            <Box width={36} height={36} borderRadius={3} backgroundColor="surfaceHover" />
            <Box flex={1}>
              <Text variant="bodyStrong">{e.institution}</Text>
              <Text variant="caption" color="textMuted">{[e.degree, e.course].filter(Boolean).join(' · ')}</Text>
              <Text variant="caption" color="textMuted">{dateRange(e.startDate, e.endDate, e.isCurrent)}</Text>
            </Box>
          </Box>
        ))}
      </Box>

      <Box gap={3}>
        <Text variant="title">Skills</Text>
        {skills.length === 0 ? (
          <Text variant="body" color="textMuted">Nothing added yet.</Text>
        ) : (
          <Box flexDirection="row" flexWrap="wrap" gap={2}>
            {skills.map((s) => <Tag key={s}>{s}</Tag>)}
          </Box>
        )}
      </Box>
    </Box>
  )
}

function PostsTab({ username, isSelf }: { username: string; isSelf: boolean }) {
  const { data } = useProfilePosts(username)
  return (
    <Box gap={1} paddingTop={4} paddingBottom={4}>
      <Box flexDirection="row" alignItems="center" justifyContent="space-between" marginBottom={2}>
        <Text variant="heading">Posts</Text>
        {isSelf && <Button size={2} variant="soft" color="neutral" onPress={() => router.push('/posts/new')}>New Post</Button>}
      </Box>
      {data.isEmpty ? (
        <Box alignItems="center" gap={2} paddingVertical={9}>
          <Text variant="bodyStrong">No Posts Yet</Text>
          <Text variant="body" color="textMuted">
            {isSelf ? 'Share your first post and start the conversation.' : "This person hasn't posted anything yet."}
          </Text>
        </Box>
      ) : (
        <Box gap={3}>
          {data.cards.map((post) => (
            <PostCard
              key={post.id}
              author={{ name: post.name, avatarUri: post.avatarUrl ?? undefined }}
              timeAgo={post.time}
              body={post.text}
              imageUri={post.image ?? undefined}
              likes={post.likes}
              comments={post.comments}
              onComment={() => router.push(`/posts/${post.id}/comments`)}
            />
          ))}
        </Box>
      )}
    </Box>
  )
}

function ActivitiesTab({ username, isSelf }: { username: string; isSelf: boolean }) {
  const { data } = useTimeline(username)
  const who = isSelf ? 'You' : 'They'

  if (data.activities.length === 0) {
    return (
      <Box alignItems="center" paddingVertical={9}>
        <Text variant="body" color="textMuted">No activity yet.</Text>
      </Box>
    )
  }

  return (
    <Box paddingTop={2} paddingBottom={4}>
      {data.activities.map((a: any) => {
        const route = entityRoute(a.entityType, a.entityId)
        return (
          <Pressable key={a.id} disabled={!route} onPress={() => route && router.push(route as any)}>
            <Box paddingVertical={3} borderBottomWidth={1} style={{ borderColor: 'rgba(0,0,0,0.06)' }}>
              <Text variant="body">{activitySentence(a, who)}</Text>
              <Text variant="caption" color="textMuted">{timeAgo(a.createdAt)}</Text>
            </Box>
          </Pressable>
        )
      })}
    </Box>
  )
}

function ConnectButton({ username, connectionState, targetUserId }: { username: string; connectionState: string; targetUserId: string }) {
  const actions = useConnectionActions(username)
  if (connectionState === 'accepted') {
    return <Button size={2} variant="soft" color="neutral" disabled>Connected</Button>
  }
  if (connectionState === 'pending') {
    return <Button size={2} variant="soft" color="neutral" disabled>Pending</Button>
  }
  return (
    <Button size={2} disabled={actions.connect.isPending} onPress={() => actions.connect.mutate(targetUserId)}>
      Connect
    </Button>
  )
}

function ProfileView({ username }: { username: string }) {
  const { user: me } = useAuth()
  const { data } = useProfile(username)
  const user = data.user
  const connectionState: string = data.connectionState
  const isSelf = connectionState === 'self' || user.username === me?.username
  const [activeTab, setActiveTab] = useState<Tab>('About')
  const name = fullName(user)

  return (
    <ScrollView contentContainerStyle={{ paddingBottom: 32 }}>
      <Box flexDirection="row" alignItems="center" justifyContent="space-between" paddingHorizontal={5} paddingVertical={3}>
        <IconButton name="arrowLeft" accessibilityLabel="Back" variant="ghost" color="neutral" onPress={() => router.back()} />
        <Text variant="bodyStrong" numberOfLines={1}>{user.username ? `@${user.username}` : name}</Text>
        {isSelf ? (
          <IconButton name="settings" accessibilityLabel="Settings" variant="ghost" color="neutral" onPress={() => router.push('/settings')} />
        ) : (
          <Box width={32} />
        )}
      </Box>

      <Box>
        {user.coverImageUrl ? (
          <Image source={{ uri: user.coverImageUrl }} style={{ height: 130, width: '100%' }} />
        ) : (
          <Box height={130} style={{ backgroundColor: '#4338CA' }} />
        )}
        <Box style={{ position: 'absolute', left: 20, bottom: -32 }}>
          <Box borderWidth={4} borderRadius="full" style={{ borderColor: '#fff' }}>
            <Avatar uri={user.avatarUrl ?? undefined} name={name} size="lg" />
          </Box>
        </Box>
      </Box>

      <Box paddingHorizontal={5} paddingTop={7} gap={3}>
        <Box flexDirection="row" alignItems="flex-start" justifyContent="space-between">
          <Box flex={1}>
            <Box flexDirection="row" alignItems="center" gap={2}>
              <Text variant="heading">{name}</Text>
              {user.isVerified ? <Icon name="check" size="sm" color="accent" /> : null}
            </Box>
            {user.headline ? <Text variant="body" color="textMuted">{user.headline}</Text> : null}
            {user.location ? <Text variant="caption" color="textMuted">{user.location}</Text> : null}
          </Box>
          {isSelf ? (
            <IconButton name="edit" accessibilityLabel="Edit profile" variant="soft" color="neutral" onPress={() => router.push('/profile/edit')} />
          ) : (
            <ConnectButton username={username} connectionState={connectionState} targetUserId={user.id} />
          )}
        </Box>

        <Pressable disabled={!isSelf} onPress={() => isSelf && router.push('/connections')}>
          <Text variant="label" color={isSelf ? 'accentText' : 'text'}>{compactCount(user.connectionCount)} Connections</Text>
        </Pressable>

        <Box flexDirection="row" gap={5} borderBottomWidth={1} style={{ borderColor: 'rgba(0,0,0,0.08)' }}>
          {TABS.map((t) => (
            <Pressable key={t} onPress={() => setActiveTab(t)}>
              <Box paddingBottom={2} borderBottomWidth={2} style={{ borderColor: activeTab === t ? '#2977ff' : 'transparent' }}>
                <Text variant="bodyStrong" color={activeTab === t ? 'accentText' : 'textMuted'}>{t}</Text>
              </Box>
            </Pressable>
          ))}
        </Box>

        {activeTab === 'About' && <AboutTab user={user} />}
        {activeTab === 'Posts' && (
          <QueryBoundary key={`posts-${username}`}>
            <PostsTab username={username} isSelf={isSelf} />
          </QueryBoundary>
        )}
        {activeTab === 'Activities' && (
          <QueryBoundary key={`acts-${username}`}>
            <ActivitiesTab username={username} isSelf={isSelf} />
          </QueryBoundary>
        )}
      </Box>
    </ScrollView>
  )
}

export default function ProfileScreen({ usernameParam }: { usernameParam?: string }) {
  const { user } = useAuth()
  const username = usernameParam && usernameParam !== 'me' ? usernameParam : user?.username

  if (!username) {
    return (
      <Box flex={1} backgroundColor="bg" alignItems="center" justifyContent="center" gap={3} paddingHorizontal={6}>
        <Text variant="bodyStrong">Finish setting up your profile</Text>
        <Text variant="body" color="textMuted" style={{ textAlign: 'center' }}>
          You don&apos;t have a username yet. Complete onboarding to get one.
        </Text>
        <Button onPress={() => router.replace('/(tabs)/home')}>Back to Home</Button>
      </Box>
    )
  }

  return (
    <Box flex={1} backgroundColor="bg">
      <QueryBoundary
        key={username}
        fallback={(err, retry) => (
          <Box flex={1} alignItems="center" justifyContent="center" gap={3}>
            <DefaultErrorState error={err} onRetry={retry} />
          </Box>
        )}
      >
        <ProfileView username={username} />
      </QueryBoundary>
    </Box>
  )
}
