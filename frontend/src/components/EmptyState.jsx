import { Button, Flex, Heading, Text } from '@radix-ui/themes'

/** Reference illustrations with real next actions, shared by list screens. */
export default function EmptyState({ image, title, children, action, onAction, secondaryAction, onSecondaryAction }) {
  return <Flex direction="column" align="center" justify="center" gap="3" px="5" py="6" className="reference-empty-state">
    {image && <img src={image} alt="" width="250" height="210" style={{ objectFit: 'contain', maxWidth: '100%' }} />}
    <Heading as="h2" size="5" align="center">{title}</Heading>
    <Text size="2" color="gray" align="center" style={{ maxWidth: 340, lineHeight: 1.7 }}>{children}</Text>
    {action && <Button radius="full" mt="2" onClick={onAction}>{action}</Button>}
    {secondaryAction && <Button radius="full" variant="ghost" onClick={onSecondaryAction}>{secondaryAction}</Button>}
  </Flex>
}
