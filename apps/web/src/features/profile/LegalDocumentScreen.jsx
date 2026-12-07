import { Flex, Text, Button } from '@radix-ui/themes'
import PhoneShell from '../../components/PhoneShell.jsx'
import SettingsHeader from '../../components/SettingsHeader.jsx'
const documents = {
  terms: { title: 'Terms of Service', url: import.meta.env.VITE_TERMS_URL },
  privacy: { title: 'Privacy Policy', url: import.meta.env.VITE_PRIVACY_POLICY_URL },
  guidelines: { title: 'Community Guidelines', url: import.meta.env.VITE_COMMUNITY_GUIDELINES_URL },
}
export default function LegalDocumentScreen({ kind }) {
  const document = documents[kind]
  let url = ''
  try { const parsed = new URL(document.url); if (parsed.protocol === 'https:' && !parsed.username && !parsed.password) url = parsed.href } catch { /* approved link not supplied */ }
  return <PhoneShell><SettingsHeader title={document.title} /><Flex direction="column" px="5" py="5" gap="4">
    {url ? <><Text>Read the current {document.title.toLowerCase()}.</Text><Button asChild><a href={url} target="_blank" rel="noopener noreferrer">Open {document.title}</a></Button></> : <Text>The approved {document.title.toLowerCase()} has not been published yet.</Text>}
  </Flex></PhoneShell>
}
