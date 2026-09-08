import { createContext, useContext, useMemo } from 'react'
import { API_URL } from '../utils/config.js'
import { createApiClient } from '../services/client.js'
import { useAuth } from './AuthProvider.jsx'

/**
 * Exposes one configured API client to the whole app via `useApi()`. The
 * client's bearer token comes from whatever auth strategy is active — call
 * sites never see the token or `getToken` directly.
 */
const ApiContext = createContext(null)

export function ApiProvider({ children }) {
  const { getToken } = useAuth()
  const client = useMemo(() => createApiClient({ baseUrl: API_URL, getToken }), [getToken])
  return <ApiContext.Provider value={client}>{children}</ApiContext.Provider>
}

export function useApi() {
  const client = useContext(ApiContext)
  if (!client) throw new Error('useApi must be used within <ApiProvider>')
  return client
}
