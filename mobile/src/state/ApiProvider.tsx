import type { ReactNode } from "react";
import {
  ApiProvider as SharedApiProvider,
  useApi,
} from "@hatch/api/ApiProvider";
import { API_URL } from "../utils/config";
import { useAuth } from "./AuthProvider";

export { useApi };

/**
 * Wires the shared `@hatch/api` client to this app's own `AuthProvider`
 * (`expo-secure-store`-backed token, vs. the web's `localStorage`) — the one
 * seam `@hatch/api` can't own itself.
 */
export function ApiProvider({ children }: { children: ReactNode }) {
  const { getToken, client } = useAuth();
  return (
    <SharedApiProvider baseUrl={API_URL} getToken={getToken} client={client}>
      {children}
    </SharedApiProvider>
  );
}
