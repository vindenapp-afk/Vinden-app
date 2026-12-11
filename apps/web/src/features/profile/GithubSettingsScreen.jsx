import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Flex, Text, Heading, IconButton, Button, Box, Badge, Separator } from '@radix-ui/themes'
import { ArrowLeftIcon, GitHubLogoIcon } from '@radix-ui/react-icons'
import PhoneShell from '../../components/PhoneShell.jsx'
import { useApi } from '../../state/ApiProvider.jsx'
import { goBack } from '../../utils/goBack.js'
import {
  GITHUB_STATE_KEY,
  githubErrorCode,
  githubErrorMessage,
  isGithubUrl,
  parseGithubCallback,
  startGithubConnect,
} from '../../services/github.js'
import {
  useCompleteGithub,
  useDisconnectGithub,
  useGithubRepos,
  useGithubStatus,
} from '../../services/github.hooks.js'

function readState() {
  try {
    return sessionStorage.getItem(GITHUB_STATE_KEY)
  } catch {
    return null
  }
}
function writeState(value) {
  try {
    if (value) sessionStorage.setItem(GITHUB_STATE_KEY, value)
    else sessionStorage.removeItem(GITHUB_STATE_KEY)
  } catch {
    /* storage blocked: the callback will ask to connect again */
  }
}

function Repos({ connected }) {
  const repos = useGithubRepos(connected)
  const status = useGithubStatus()
  const code = githubErrorCode(repos.error)
  useEffect(() => {
    // GitHub revoked access: the status now says "reconnect".
    if (code === 'github_reconnect_required') status.refetch()
  }, [code]) // eslint-disable-line react-hooks/exhaustive-deps

  if (repos.isPending) return <Text size="2" color="gray" role="status">Loading repositories…</Text>
  if (repos.isError)
    return (
      <Flex direction="column" gap="2" align="start">
        <Text size="2" color="red" role="alert">{githubErrorMessage(repos.error)}</Text>
        <Button size="1" variant="soft" onClick={() => repos.refetch()}>Try again</Button>
      </Flex>
    )
  const { items, installUrl } = repos.data
  return (
    <Flex direction="column" gap="2">
      {items.length === 0 ? (
        <Text size="2" color="gray">No repositories shared with Vinden yet. Choose them on GitHub.</Text>
      ) : (
        items.map((r) => (
          <Flex key={r.id} align="center" justify="between" gap="3" py="2" style={{ borderBottom: '1px solid var(--gray-4)' }}>
            <Box style={{ minWidth: 0 }}>
              <Text size="2" weight="bold" style={{ display: 'block', overflowWrap: 'anywhere' }}>{r.fullName}</Text>
              <Text size="1" color="gray">Default branch {r.defaultBranch}</Text>
            </Box>
            <Badge color={r.private ? 'amber' : 'gray'} variant="soft">{r.private ? 'Private' : 'Public'}</Badge>
          </Flex>
        ))
      )}
      {isGithubUrl(installUrl) && (
        <Button asChild size="2" variant="soft" style={{ alignSelf: 'start' }}>
          <a href={installUrl}>Choose repositories on GitHub</a>
        </Button>
      )}
    </Flex>
  )
}

export default function GithubSettingsScreen() {
  const navigate = useNavigate()
  const client = useApi()
  const status = useGithubStatus()
  const complete = useCompleteGithub()
  const disconnect = useDisconnectGithub()
  const [message, setMessage] = useState(null)
  const [starting, setStarting] = useState(false)
  const handled = useRef(false)

  useEffect(() => {
    if (handled.current) return
    handled.current = true
    const result = parseGithubCallback(window.location.search, readState())
    if (result.kind === 'none') return
    writeState(null)
    window.history.replaceState(null, '', window.location.pathname)
    if (result.kind === 'error') setMessage({ tone: 'red', text: result.message })
    else if (result.kind === 'installed') {
      setMessage({ tone: 'green', text: 'Repository access updated on GitHub.' })
      status.refetch()
    } else
      complete.mutate(
        { state: result.state, code: result.code },
        {
          onSuccess: (s) => setMessage({ tone: 'green', text: `Connected as @${s.login}.` }),
          onError: (e) => setMessage({ tone: 'red', text: githubErrorMessage(e) }),
        },
      )
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  async function connect() {
    setStarting(true)
    setMessage(null)
    try {
      const { url, state } = await startGithubConnect(client)
      if (!isGithubUrl(url)) throw new Error('Invalid GitHub address.')
      writeState(state)
      window.location.assign(url)
    } catch (e) {
      setMessage({ tone: 'red', text: githubErrorMessage(e) })
      setStarting(false)
    }
  }

  function onDisconnect() {
    if (!window.confirm('Disconnect GitHub? Vinden will lose access to your repositories.')) return
    setMessage(null)
    disconnect.mutate(undefined, {
      onSuccess: (r) =>
        setMessage(
          r.revokedAtGithub
            ? { tone: 'green', text: 'GitHub disconnected.' }
            : {
                tone: 'amber',
                text: 'GitHub disconnected here, but GitHub did not confirm it. You can also remove Vinden under GitHub Settings, Applications.',
              },
        ),
      onError: (e) => setMessage({ tone: 'red', text: githubErrorMessage(e) }),
    })
  }

  const s = status.data
  const busy = starting || complete.isPending || disconnect.isPending

  return (
    <PhoneShell>
      <Flex direction="column" pb="6">
        <Flex align="center" gap="3" px="5" py="3" flexShrink="0">
          <IconButton variant="ghost" color="gray" onClick={() => goBack(navigate)} aria-label="Back">
            <ArrowLeftIcon width="20" height="20" />
          </IconButton>
          <Heading size="5">GitHub</Heading>
        </Flex>

        <Flex direction="column" px="5" gap="5">
          <Text size="2" color="gray">
            Connect GitHub to submit your projects for verification. Vinden can read only the repositories you choose, and never writes to them.
          </Text>

          {message && <Text size="2" color={message.tone} role={message.tone === 'red' ? 'alert' : 'status'}>{message.text}</Text>}

          {status.isPending && <Text size="2" color="gray" role="status">Loading…</Text>}
          {status.isError && (
            <Flex direction="column" gap="2" align="start">
              <Text size="2" color="red" role="alert">Could not load your GitHub connection.</Text>
              <Button size="1" variant="soft" onClick={() => status.refetch()}>Try again</Button>
            </Flex>
          )}

          {s && (
            <Flex align="center" justify="between" gap="3">
              <Flex align="center" gap="3" style={{ minWidth: 0 }}>
                <GitHubLogoIcon width="22" height="22" />
                <Box style={{ minWidth: 0 }}>
                  <Text size="2" weight="bold" style={{ display: 'block' }}>
                    {s.connected ? `@${s.login}` : 'Not connected'}
                  </Text>
                  <Text size="1" color={s.status === 'revoked' ? 'red' : 'gray'}>
                    {!s.configured
                      ? 'GitHub connection is not available yet.'
                      : s.status === 'revoked'
                        ? 'Access expired or was revoked. Connect again.'
                        : s.connected
                          ? `Connected ${new Date(s.connectedAt).toLocaleDateString()}`
                          : 'Connect to submit projects from GitHub.'}
                  </Text>
                </Box>
              </Flex>
              {s.connected ? (
                <Button size="2" variant="soft" color="red" disabled={busy} onClick={onDisconnect}>
                  {disconnect.isPending ? 'Disconnecting…' : 'Disconnect'}
                </Button>
              ) : (
                <Button size="2" disabled={busy || !s.configured} onClick={connect}>
                  {starting || complete.isPending ? 'Connecting…' : s.status === 'revoked' ? 'Reconnect' : 'Connect'}
                </Button>
              )}
            </Flex>
          )}

          {s?.projects && (
            <Text size="2" color={s.projects.used >= s.projects.limit ? 'red' : 'gray'}>
              Free project submissions: {s.projects.used} of {s.projects.limit} used. Each GitHub project you publish uses one, and deleting a work does not give it back.
            </Text>
          )}

          {s?.connected && (
            <>
              <Separator size="4" />
              <Flex direction="column" gap="3">
                <Heading as="h2" size="4">Repositories</Heading>
                <Repos connected={s.connected} />
              </Flex>
            </>
          )}
        </Flex>
      </Flex>
    </PhoneShell>
  )
}
