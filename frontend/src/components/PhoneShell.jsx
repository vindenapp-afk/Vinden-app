import { Box } from '@radix-ui/themes'
import StatusBar from './StatusBar.jsx'
import { useInRouterContext } from 'react-router-dom'
import DesktopNav from './DesktopNav.jsx'

// Responsive browser shell; device chrome belongs to Expo, not the web app.
export default function PhoneShell({ children, scroll = true, footer = null }) {
  const signedInLayout = useInRouterContext()
  return (
    <div className={`app-viewport${signedInLayout ? ' app-viewport-signed-in' : ''}`}>
      {signedInLayout && <DesktopNav />}
      <div className="app-screen">
        {/* Mock iOS-style chrome, not real app content — hidden from assistive
            tech so it doesn't get announced as unlabelled floating content. */}
        <div className="device-chrome" aria-hidden="true">
          <StatusBar />
        </div>
        <main className={scroll ? 'app-screen-scroll' : 'app-screen-body'} style={{ display: 'flex', flexDirection: 'column' }}>
          {children}
        </main>
        {footer && <footer>{footer}</footer>}
        <Box className="device-chrome" flexShrink="0" py="2" style={{ display: 'flex', justifyContent: 'center' }} aria-hidden="true">
          <Box style={{ width: 134, height: 5, borderRadius: 999, background: 'var(--gray-8)' }} />
        </Box>
      </div>
    </div>
  )
}
