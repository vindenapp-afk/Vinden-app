import { useNavigate, useParams } from 'react-router-dom'
import { Flex, Heading, IconButton, Text } from '@radix-ui/themes'
import { ArrowLeftIcon } from '@radix-ui/react-icons'
import PhoneShell from '../../components/PhoneShell.jsx'
import QueryBoundary from '../../components/QueryBoundary.jsx'
import EvidencePackage from '../../components/EvidencePackage.jsx'
import { useSharedEvidence } from '../../services/evidence.hooks.js'
import { goBack } from '../../utils/goBack.js'

function Body({ applicationId }) {
  const { data } = useSharedEvidence(applicationId)
  return <EvidencePackage evidence={data} title="What you shared" viewer="candidate" />
}

/** The candidate's own copy of the evidence an application sent to the company. */
export default function SharedEvidenceScreen() {
  const navigate = useNavigate()
  const { applicationId } = useParams()
  return (
    <PhoneShell>
      <Flex direction="column" pb="6">
        <Flex align="center" gap="3" px="5" py="3" flexShrink="0">
          <IconButton variant="ghost" color="gray" onClick={() => goBack(navigate)} aria-label="Back">
            <ArrowLeftIcon width="20" height="20" />
          </IconButton>
          <Heading size="5">Shared evidence</Heading>
        </Flex>
        <Flex direction="column" px="5">
          <QueryBoundary fallback={() => <Text size="2" color="gray">Could not load the shared evidence.</Text>}>
            <Body applicationId={applicationId} />
          </QueryBoundary>
        </Flex>
      </Flex>
    </PhoneShell>
  )
}
