import {
  ApiProvider as SharedApiProvider,
  useApi,
} from "@hatch/api/ApiProvider";
import { API_URL } from "../utils/config.js";
import { useAuth } from "./AuthProvider.jsx";

export { useApi };

/**
 * Wires the shared `@hatch/api` client to this app's own `AuthProvider`
 * (`localStorage`-backed token, vs. the native app's `expo-secure-store`) —
 * the one seam `@hatch/api` can't own itself.
 */
export function ApiProvider({ children }) {
  const { getToken, client } = useAuth();
  return (
    <SharedApiProvider baseUrl={API_URL} getToken={getToken} client={client}>
      {children}
    </SharedApiProvider>
  );
}
