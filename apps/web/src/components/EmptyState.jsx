import { Button, Flex, Heading, Text } from '@radix-ui/themes'

/** Compact empty state with a real next action, shared by list screens. */
export default function EmptyState({ image, title, children, action, onAction, secondaryAction, onSecondaryAction }) {
  return <Flex direction="column" align="center" justify="center" gap="2" px="5" py="6" className="reference-empty-state">
    {image && <img src={image} alt="" width="140" height="118" style={{ objectFit: 'contain', maxWidth: '100%', opacity: 0.9, marginBottom: 4 }} />}
    <Heading as="h2" size="4" align="center">{title}</Heading>
    <Text size="2" color="gray" align="center" style={{ maxWidth: 380, lineHeight: 1.6 }}>{children}</Text>
    {(action || secondaryAction) && (
      <Flex gap="2" mt="2">
        {action && <Button onClick={onAction}>{action}</Button>}
        {secondaryAction && <Button variant="soft" color="gray" onClick={onSecondaryAction}>{secondaryAction}</Button>}
      </Flex>
    )}
  </Flex>
}
