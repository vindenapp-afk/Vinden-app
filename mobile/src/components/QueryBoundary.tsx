import { Component, Suspense, type ReactNode } from 'react'
import { QueryErrorResetBoundary } from '@tanstack/react-query'
import { Box, Text, Button, Spinner } from '@hatch/ui'
import { ApiError } from '../services/ApiError'

type ErrorBoundaryProps = {
  children: ReactNode
  onReset: () => void
  fallback?: (error: unknown, reset: () => void) => ReactNode
}
type ErrorBoundaryState = { error: unknown }

class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { error: null }

  static getDerivedStateFromError(error: unknown) {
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

export function DefaultErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const rateLimited = error instanceof ApiError && error.isRateLimited
  const message = error instanceof Error ? error.message : undefined
  return (
    <Box flex={1} alignItems="center" justifyContent="center" gap={3} paddingHorizontal={6}>
      <Text variant="title">{rateLimited ? 'Slow down a moment' : 'Something went wrong'}</Text>
      <Text variant="body" color="textMuted" style={{ textAlign: 'center' }}>
        {rateLimited ? 'You are making requests too quickly. Try again shortly.' : message || 'Failed to load this screen.'}
      </Text>
      {onRetry && (
        <Button size={2} variant="soft" color="neutral" onPress={onRetry}>
          Try again
        </Button>
      )}
    </Box>
  )
}

function DefaultPending() {
  return (
    <Box flex={1} alignItems="center" justifyContent="center">
      <Spinner size={3} />
    </Box>
  )
}

/**
 * Wrap any subtree that uses `useSuspenseQuery`/`useSuspenseInfiniteQuery`.
 * Ported from frontend/src/components/QueryBoundary.jsx. Give it a `key` tied
 * to a route param to force a reset when navigating between two instances of
 * the same screen (e.g. post A → post B).
 */
export function QueryBoundary({
  children,
  pending,
  fallback,
}: {
  children: ReactNode
  pending?: ReactNode
  fallback?: (error: unknown, reset: () => void) => ReactNode
}) {
  return (
    <QueryErrorResetBoundary>
      {({ reset }) => (
        <ErrorBoundary onReset={reset} fallback={fallback}>
          <Suspense fallback={pending ?? <DefaultPending />}>{children}</Suspense>
        </ErrorBoundary>
      )}
    </QueryErrorResetBoundary>
  )
}
