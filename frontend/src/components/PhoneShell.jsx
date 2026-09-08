import { Box } from '@radix-ui/themes'
import StatusBar from './StatusBar.jsx'

// Wraps every screen so the app reads as a mobile app regardless of the
// browser window it's viewed in: fixed mobile width, framed on desktop,
// with the same status bar + home-indicator chrome seen on every Figma frame.
export default function PhoneShell({ children, scroll = true, footer = null }) {
  return (
    <div className="app-viewport">
      <div className="app-screen">
        {/* Mock iOS-style chrome, not real app content — hidden from assistive
            tech so it doesn't get announced as unlabelled floating content. */}
        <div aria-hidden="true">
          <StatusBar />
        </div>
        <main className={scroll ? 'app-screen-scroll' : 'app-screen-body'} style={{ display: 'flex', flexDirection: 'column' }}>
          {children}
        </main>
        {footer && <footer>{footer}</footer>}
        <Box flexShrink="0" py="2" style={{ display: 'flex', justifyContent: 'center' }} aria-hidden="true">
          <Box style={{ width: 134, height: 5, borderRadius: 999, background: 'var(--gray-8)' }} />
        </Box>
      </div>
    </div>
  )
}
