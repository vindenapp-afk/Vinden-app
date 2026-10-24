import { Component, Suspense } from 'react'
import { QueryErrorResetBoundary } from '@tanstack/react-query'
import { Flex, Text, Button, Heading } from '@radix-ui/themes'
import { InlineLoading } from './RouteFallback.jsx'
import { ApiError } from '../services/ApiError.js'

class ErrorBoundary extends Component {
  state = { error: null }

  static getDerivedStateFromError(error) {
    return { error }
  }

  reset = () => {
    this.props.onReset?.()
    this.setState({ error: null })
  }

  render() {
    if (!this.state.error) return this.props.children
    if (this.props.fallback) return this.props.fallback(this.state.error, this.reset)
    return <DefaultErrorState error={this.state.error} onRetry={this.reset} />
  }
}

export function DefaultErrorState({ error, onRetry }) {
  const rateLimited = error instanceof ApiError && error.isRateLimited
  return (
    <Flex direction="column" align="center" justify="center" gap="3" px="6" style={{ flex: 1, minHeight: 240 }}>
      <Heading as="h2" size="3">{rateLimited ? 'Slow down a moment' : 'Something went wrong'}</Heading>
      <Text size="2" color="gray" align="center">
        {rateLimited
          ? 'You are making requests too quickly. Try again shortly.'
          : error?.message || 'Failed to load this screen.'}
      </Text>
      {onRetry && (
        <Button size="2" variant="soft" onClick={onRetry}>
          Try again
        </Button>
      )}
    </Flex>
  )
}

/**
 * Wrap any subtree that uses `useSuspenseQuery`. Shows `pending` while data
 * loads and a retryable error state on failure (React Query's reset is hooked
 * up so "Try again" refetches rather than just re-rendering the same error).
 *
 * To force a reset when a route param changes, give the boundary a `key`:
 *   <QueryBoundary key={id}> … </QueryBoundary>
 */
export default function QueryBoundary({ children, pending, fallback }) {
  return (
    <QueryErrorResetBoundary>
      {({ reset }) => (
        <ErrorBoundary onReset={reset} fallback={fallback}>
          <Suspense fallback={pending ?? <InlineLoading />}>{children}</Suspense>
        </ErrorBoundary>
      )}
    </QueryErrorResetBoundary>
  )
}
