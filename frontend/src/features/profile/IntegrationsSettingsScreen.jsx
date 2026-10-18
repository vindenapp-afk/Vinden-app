import { useEffect, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useApi } from '@hatch/api/ApiProvider'
import { Button, Flex, Text } from '@radix-ui/themes'
import { LinkedInLogoIcon, GitHubLogoIcon, FigmaLogoIcon } from '@radix-ui/react-icons'
import PhoneShell from '../../components/PhoneShell.jsx'
import SettingsHeader from '../../components/SettingsHeader.jsx'

const ICONS = { linkedin: LinkedInLogoIcon, github: GitHubLogoIcon, figma: FigmaLogoIcon }
export default function IntegrationsSettingsScreen() {
  const api = useApi()
  const query = useQuery({ queryKey: ['integrations'], queryFn: () => api.get('/integrations') })
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const processed = useRef(false)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    if (processed.current || !params.has('state')) return
    processed.current = true
    const state = params.get('state')
    const code = params.get('code')
    const expected = sessionStorage.getItem('vinden.integration-state')
    sessionStorage.removeItem('vinden.integration-state')
    window.history.replaceState(null, '', window.location.pathname)
    if (!expected || state !== expected || !code || params.has('error')) { setError('Account connection was cancelled or expired. Please connect again.'); return }
    setBusy('callback')
    api.post('/integrations/complete', { state, code }).then(() => query.refetch()).catch(e => setError(e.message || 'Could not connect this account.')).finally(() => setBusy(''))
  }, [api, query])
  async function change(item) {
    if (busy) return
    setBusy(item.key)
    setError('')
    try {
      if (item.connection) { await api.del(`/integrations/${item.key}`); await query.refetch(); setBusy(''); return }
      const result = await api.post(`/integrations/${item.key}/connect`)
      const url = new URL(result.url)
      if (url.protocol !== 'https:' || !['github.com', 'www.figma.com', 'www.linkedin.com'].includes(url.hostname)) throw new Error('Invalid connection destination.')
      sessionStorage.setItem('vinden.integration-state', result.state)
      window.location.assign(url.href)
    } catch (e) { setError(e.message || 'Could not update this connection.'); setBusy('') }
  }
  return <PhoneShell><SettingsHeader title="Integrations" /><Flex direction="column" px="5" pb="6" gap="3">
    <Text color="gray" size="2">Link your verified profiles. Vinden does not retain access to your provider accounts.</Text>
    {error && <Text role="alert" color="red">{error}</Text>}
    {query.isPending && <Text role="status">Loading connections…</Text>}
    {query.isError && <><Text role="alert">Could not load connections.</Text><Button onClick={() => query.refetch()}>Try again</Button></>}
    {query.data?.items.map(item => { const Icon = ICONS[item.key]; return <Flex key={item.key} align="center" justify="between" py="4" gap="3" style={{ borderBottom: '1px solid var(--gray-4)' }}><Flex gap="3" align="center">{Icon && <Icon width="20" height="20" />}<Flex direction="column"><Text weight="bold">{item.label}</Text><Text size="2" color="gray">{item.connection ? item.connection.displayName : item.configured ? 'Not connected' : 'Not available yet'}</Text></Flex></Flex><Button disabled={!!busy || (!item.configured && !item.connection)} variant={item.connection ? 'soft' : 'solid'} onClick={() => change(item)}>{busy === item.key ? 'Updating…' : item.connection ? 'Disconnect' : 'Connect'}</Button></Flex> })}
    <Text size="1" color="gray">Disconnecting removes the profile link from Vinden. You can also revoke Vinden’s authorization in your provider’s account settings.</Text>
  </Flex></PhoneShell>
}
