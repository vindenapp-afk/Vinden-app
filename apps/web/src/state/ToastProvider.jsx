import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { Box, Flex, Text } from '@radix-ui/themes'

/**
 * Minimal transient-toast stack. Used for cross-cutting feedback that isn't
 * tied to one screen — chiefly the global 429 "slow down" nudge wired from the
 * query client (see queryClient.js → registerGlobalToast).
 */
const ToastContext = createContext(() => {})

// Module-level bridge so non-React code (the QueryClient error handlers) can
// raise a toast once the provider has mounted.
let globalToast = null
export function registerGlobalToast(fn) {
  globalToast = fn
}
export function emitGlobalToast(message, opts) {
  globalToast?.(message, opts)
}

export function useToast() {
  return useContext(ToastContext)
}

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([])
  const seenRef = useRef(new Map()) // message → last-shown ts (dedupe bursts)

  const dismiss = useCallback((id) => setToasts((t) => t.filter((x) => x.id !== id)), [])

  const toast = useCallback((message, { tone = 'neutral', durationMs = 4000 } = {}) => {
    if (!message) return
    const now = Date.now()
    const last = seenRef.current.get(message) ?? 0
    if (now - last < 3000) return // one identical toast per 3s
    seenRef.current.set(message, now)

    const id = `${now}-${Math.random().toString(36).slice(2, 7)}`
    setToasts((t) => [...t, { id, message, tone }])
    setTimeout(() => dismiss(id), durationMs)
  }, [dismiss])

  useEffect(() => {
    registerGlobalToast(toast)
    return () => registerGlobalToast(null)
  }, [toast])

  const value = useMemo(() => toast, [toast])

  return (
    <ToastContext.Provider value={value}>
      {children}
      <Box
        role="status"
        aria-live="polite"
        style={{
          position: 'fixed',
          left: '50%',
          bottom: 24,
          transform: 'translateX(-50%)',
          zIndex: 90,
          display: 'flex',
          flexDirection: 'column',
          gap: 8,
          width: 'min(92vw, 360px)',
          pointerEvents: 'none',
        }}
      >
        {toasts.map((t) => (
          <Flex
            key={t.id}
            align="center"
            justify="between"
            gap="3"
            onClick={() => dismiss(t.id)}
            style={{
              pointerEvents: 'auto',
              background: t.tone === 'error' ? 'var(--red-9)' : 'var(--gray-12)',
              color: 'white',
              borderRadius: 'var(--radius-4)',
              padding: '10px 14px',
              boxShadow: 'var(--shadow-4)',
              cursor: 'pointer',
            }}
          >
            <Text size="2" style={{ color: 'white', lineHeight: 1.4 }}>{t.message}</Text>
          </Flex>
        ))}
      </Box>
    </ToastContext.Provider>
  )
}
