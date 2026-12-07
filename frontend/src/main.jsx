import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@radix-ui/themes/styles.css'
import './index.css'
import './brand.css'
import './design.css'
import { Theme } from '@radix-ui/themes'
import { QueryClientProvider } from '@tanstack/react-query'
import App from './App.jsx'
import { AuthProvider } from './state/AuthProvider.jsx'
import { ApiProvider } from './state/ApiProvider.jsx'
import { SocketProvider } from './realtime/SocketProvider.jsx'
import { ToastProvider } from './state/ToastProvider.jsx'
import { createQueryClient } from './state/queryClient.js'
import { initTapTargetSupport } from './utils/a11y/tapTargetSupport.js'

// Retrofits keyboard access onto the app's many `.tap-target` custom
// clickable elements — see the module for why this happens at runtime
// instead of touching every call site. Started once, for the app's lifetime.
initTapTargetSupport()

const queryClient = createQueryClient()

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <Theme accentColor="indigo" grayColor="slate" radius="small" scaling="90%" panelBackground="solid">
      <ToastProvider>
        <QueryClientProvider client={queryClient}>
          <AuthProvider>
            <ApiProvider>
              <SocketProvider>
                <App />
              </SocketProvider>
            </ApiProvider>
          </AuthProvider>
        </QueryClientProvider>
      </ToastProvider>
    </Theme>
  </StrictMode>,
)
