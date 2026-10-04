import { createContext, useContext, useMemo, type ReactNode } from "react";
import { createApiClient, type ApiClient, type GetToken } from "./client";

/**
 * Exposes one configured API client to the whole app via `useApi()`. Takes
 * `baseUrl`/`getToken` as props (rather than reading `useAuth()` itself) so
 * this stays framework-neutral between the web and native apps — each app's
 * root wires its own `AuthProvider`'s `getToken` in.
 */
const ApiContext = createContext<ApiClient | null>(null);

export function ApiProvider({
  baseUrl,
  getToken,
  client: suppliedClient,
  children,
}: {
  baseUrl: string;
  getToken: GetToken;
  client?: ApiClient;
  children: ReactNode;
}) {
  const client = useMemo(
    () => createApiClient({ baseUrl, getToken }),
    [baseUrl, getToken],
  );
  return (
    <ApiContext.Provider value={suppliedClient ?? client}>
      {children}
    </ApiContext.Provider>
  );
}

export function useApi() {
  const client = useContext(ApiContext);
  if (!client) throw new Error("useApi must be used within <ApiProvider>");
  return client;
}
