import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useApi } from '@hatch/api/ApiProvider'
import { Button, Flex, Heading, Text } from '@radix-ui/themes'
import PhoneShell from '../../components/PhoneShell.jsx'
import SettingsHeader from '../../components/SettingsHeader.jsx'

const money = (amount, currency) => new Intl.NumberFormat(undefined, { style: 'currency', currency }).format(amount / 100)
export default function BillingSettingsScreen() {
  const api = useApi()
  const billing = useQuery({ queryKey: ['billing'], queryFn: () => api.get('/billing') })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function openBilling(action) {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      const result = await api.post(`/billing/${action}`)
      const url = new URL(result.url)
      if (url.protocol !== 'https:' || !['checkout.stripe.com', 'billing.stripe.com'].includes(url.hostname)) throw new Error('Invalid billing destination.')
      window.location.assign(url.href)
    } catch (e) { setError(e.message || 'Could not open billing. Please try again.'); setBusy(false) }
  }
  const data = billing.data
  const subscribed = ['active', 'trialing'].includes(data?.status)
  return <PhoneShell><SettingsHeader title="Billing & Payments" /><Flex direction="column" px="5" pb="6" gap="5">
    {billing.isPending && <Text role="status">Loading billing details…</Text>}
    {billing.isError && <><Text role="alert">Could not load billing details.</Text><Button onClick={() => billing.refetch()}>Try again</Button></>}
    {error && <Text color="red" role="alert">{error}</Text>}
    {data && <>
      <Heading as="h2" size="4">Subscription</Heading>
      <Text>{subscribed ? data.plan?.name || 'Vinden Pro' : 'Free plan'} · {data.status}</Text>
      {!data.configured && <Text color="gray">Billing is not available yet.</Text>}
      {data.configured && <>
        {data.plan?.amount != null && <Text>{money(data.plan.amount, data.plan.currency)}{data.plan.interval ? ` / ${data.plan.interval}` : ''}</Text>}
        <Button disabled={busy} onClick={() => openBilling(subscribed ? 'portal' : 'checkout')}>{busy ? 'Opening…' : subscribed ? 'Manage subscription' : 'Upgrade'}</Button>
      </>}
      <Heading as="h2" size="4">Payment method</Heading>
      <Text>{data.paymentMethod ? `${data.paymentMethod.brand} •••• ${data.paymentMethod.last4} · Expires ${data.paymentMethod.expMonth}/${data.paymentMethod.expYear}` : 'No saved payment method.'}</Text>
      {data.paymentMethod && <Button variant="soft" disabled={busy} onClick={() => openBilling('portal')}>Update payment method</Button>}
      <Heading as="h2" size="4">Invoices</Heading>
      {!data.invoices.length && <Text color="gray">No invoices yet.</Text>}
      {data.invoices.map(invoice => <Flex key={invoice.id} justify="between" align="center" gap="3"><Text>{new Date(invoice.date * 1000).toLocaleDateString()} · {money(invoice.amount, invoice.currency)} · {invoice.status}</Text>{invoice.url?.startsWith('https://') && <a href={invoice.url} target="_blank" rel="noopener noreferrer">Download invoice</a>}</Flex>)}
    </>}
  </Flex></PhoneShell>
}
