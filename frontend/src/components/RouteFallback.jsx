import { Box } from '@radix-ui/themes'
import PhoneShell from './PhoneShell.jsx'

// Suspense fallback for lazily-loaded route screens. Keeps the phone frame
// and status bar in place (so there's no layout jump) while a screen's own
// chunk downloads — which in practice is imperceptible after the first
// navigation, since the browser caches each chunk once it's fetched.
export default function RouteFallback() {
  return (
    <PhoneShell>
      <Box role="status" aria-label="Loading screen" className="route-loading" style={{ flex: 1 }}><span className="route-loading-mark" /><span>Loading…</span></Box>
    </PhoneShell>
  )
}
