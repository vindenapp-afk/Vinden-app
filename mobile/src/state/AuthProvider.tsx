import { Platform } from "react-native";
import { useQueryClient } from "@tanstack/react-query";
import * as SecureStore from "expo-secure-store";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  createApiClient,
  createSessionScope,
  type ApiClient,
} from "../services/client";
import { ApiError } from "../services/ApiError";
import { API_URL, DEV_TOKEN } from "../utils/config";
import { revokeCurrentSession } from "@hatch/api/identity";

const TOKEN_KEY = "hatch-auth-token";

export type AuthUser = Record<string, any> | null;
export type AuthRoute = "onboarding" | "home" | null;
export type AuthStatus =
  "loading" | "anonymous" | "authenticated" | "unavailable";

export type OnboardingData = {
  firstName?: string;
  lastName?: string;
  avatarFile?: unknown; // TODO(M8/media): wire a real Blob once services/media.ts is ported.
  roles?: string[];
  roleDetails?: Record<string, Record<string, unknown>>;
  interests?: string[];
  communities?: string[];
};

type AuthContextValue = {
  status: AuthStatus;
  sessionError: string | null;
  user: AuthUser;
  route: AuthRoute;
  client: ApiClient;
  getToken: () => Promise<string | null>;
  signIn: (args: { email: string; password: string }) => Promise<any>;
  signInWithGoogle: (idToken: string) => Promise<any>;
  register: (args: {
    email: string;
    password: string;
  }) => Promise<{ email: string }>;
  verifyOtp: (args: { email: string; code: string }) => Promise<any>;
  resendOtp: (args: { email: string }) => Promise<{ sentAt: string }>;
  forgotPassword: (args: { email: string }) => Promise<{ email: string }>;
  resetPassword: (args: {
    email: string;
    code: string;
    newPassword: string;
  }) => Promise<{ ok: true }>;
  finishOnboarding: (data?: OnboardingData) => Promise<any>;
  refresh: () => Promise<any>;
  setToken: (token: string | null) => Promise<any>;
  clearToken: () => void;
  signOut: () => void;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within <AuthProvider>");
  return ctx;
}

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function clean<T extends Record<string, unknown>>(obj: T) {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined && v !== null && v !== "") out[k] = v;
  }
  return out;
}

const numOrUndef = (v: unknown) => {
  const n = Number(String(v ?? "").replace(/[^\d.]/g, ""));
  return Number.isFinite(n) && n > 0 ? n : undefined;
};

const httpsUrl = (v: unknown) => {
  const s = String(v ?? "").trim();
  if (!s) return undefined;
  return /^https?:\/\//i.test(s) ? s : `https://${s}`;
};

/**
 * Build the `POST /onboarding/role` body from an onboarding role + its detail
 * values. Field ids are aligned 1:1 with the backend `roleSchema` — ported
 * verbatim from frontend/src/state/AuthProvider.jsx's buildRolePayload.
 */
function buildRolePayload(
  role: string | undefined,
  rd: Record<string, any> = {},
) {
  if (!role) return null;

  if (role === "student") {
    if (!rd.eduLevel) return null;
    const body = clean({
      role: "student",
      eduLevel: rd.eduLevel,
      field: rd.field,
      year: rd.year,
      degree: rd.degree,
      collegeEmail: rd.collegeEmail,
    });
    if (
      ["Graduate", "Undergraduate"].includes(rd.eduLevel) &&
      !(body.field && body.year && body.degree)
    ) {
      return null;
    }
    return body;
  }

  if (role === "founder") {
    if (
      !rd.startupName ||
      !rd.industry ||
      !rd.stage ||
      !rd.teamSize ||
      !rd.fundingStage
    )
      return null;
    return clean({
      role: "founder",
      startupName: rd.startupName,
      industry: rd.industry,
      stage: rd.stage,
      teamSize: rd.teamSize,
      fundingStage: rd.fundingStage,
      website: httpsUrl(rd.website),
    });
  }

  if (role === "professional") {
    if (
      !rd.jobTitle ||
      !rd.industry ||
      !rd.experienceLevel ||
      !rd.employmentType
    )
      return null;
    return clean({
      role: "professional",
      jobTitle: rd.jobTitle,
      industry: rd.industry,
      experienceLevel: rd.experienceLevel,
      employmentType: rd.employmentType,
      careerGoals: Array.isArray(rd.careerGoals)
        ? rd.careerGoals.slice(0, 5)
        : [],
    });
  }

  if (role === "freelancer") {
    if (!rd.primarySkill || !rd.category || !rd.freelanceType) return null;
    return clean({
      role: "freelancer",
      primarySkill: rd.primarySkill,
      category: rd.category,
      freelanceType: rd.freelanceType,
      minRate: numOrUndef(rd.minRate),
      maxRate: numOrUndef(rd.maxRate),
      portfolioUrl: httpsUrl(rd.portfolioUrl),
    });
  }

  return null;
}

async function readStoredToken(): Promise<string | null> {
  try {
    return Platform.OS === "web"
      ? globalThis.localStorage?.getItem(TOKEN_KEY) || null
      : (await SecureStore.getItemAsync(TOKEN_KEY)) || null;
  } catch {
    return null;
  }
}

/**
 * Auth for the mobile app. Backed by the backend's local JWT auth
 * (`POST /auth/login` / `POST /auth/google`) — same scheme as
 * frontend/src/state/AuthProvider.jsx, just swapping `localStorage` for
 * `expo-secure-store` (async, so the stored token is loaded once at startup
 * into a ref rather than read synchronously on every render).
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const sessionScope = useRef(createSessionScope());
  const expireSession = useRef(() => {});
  const [sessionError, setSessionError] = useState<string | null>(null);
  const tokenRef = useRef<string | null>(DEV_TOKEN || null);
  const storageWrites = useRef<Promise<unknown>>(Promise.resolve());
  const [bootstrapped, setBootstrapped] = useState(false);
  const [status, setStatus] = useState<AuthStatus>("loading");
  const [user, setUser] = useState<AuthUser>(null);
  const [route, setRoute] = useState<AuthRoute>(null);

  const getToken = useCallback(async () => tokenRef.current, []);

  const client = useMemo(
    () =>
      createApiClient({
        baseUrl: API_URL,
        getToken,
        getSessionSignal: () => sessionScope.current.signal,
        onUnauthorized: () => expireSession.current(),
        // Sliding session: replace the stored token in place. Not persist():
        // that advances the session scope and clears the query cache.
        onSessionRenewed: (token: string) => {
          tokenRef.current = token;
          if (Platform.OS === "web") {
            try {
              globalThis.localStorage?.setItem(TOKEN_KEY, token);
            } catch {
              /* Storage may be blocked; the in-memory token still works. */
            }
          } else {
            storageWrites.current = storageWrites.current
              .catch(() => {})
              .then(() => SecureStore.setItemAsync(TOKEN_KEY, token))
              .catch(() => {});
          }
        },
      }),
    [getToken],
  );

  const persist = useCallback(
    (token: string | null) => {
      sessionScope.current.advance();
      queryClient.clear();
      setSessionError(null);
      tokenRef.current = token || null;
      if (Platform.OS === "web") {
        try {
          if (token) globalThis.localStorage?.setItem(TOKEN_KEY, token);
          else globalThis.localStorage?.removeItem(TOKEN_KEY);
        } catch {
          /* Storage may be blocked; retain the in-memory session. */
        }
      } else {
        // Preserve login/logout order even when native storage finishes slowly.
        storageWrites.current = storageWrites.current
          .catch(() => {})
          .then(() =>
            token
              ? SecureStore.setItemAsync(TOKEN_KEY, token)
              : SecureStore.deleteItemAsync(TOKEN_KEY),
          )
          .catch(() => {});
      }
    },
    [queryClient],
  );

  const refresh = useCallback(async () => {
    const revision = sessionScope.current.version;
    setSessionError(null);
    if (!tokenRef.current) {
      setUser(null);
      setRoute(null);
      setStatus("anonymous");
      return null;
    }
    if (!user) setStatus("loading");
    try {
      const res = await client.get("/auth/me");
      if (revision !== sessionScope.current.version) return null;
      setUser(res.user ?? null);
      setRoute(res.route ?? null);
      setStatus("authenticated");
      return res;
    } catch (err) {
      if (revision !== sessionScope.current.version) return null;
      if (err instanceof ApiError && err.isUnauthorized) {
        persist(null);
        setUser(null);
        setRoute(null);
        setStatus("anonymous");
        return null;
      }
      setSessionError(
        err instanceof Error ? err.message : "Could not restore your session.",
      );
      setStatus(user ? "authenticated" : "unavailable");
      throw err;
    }
  }, [client, persist, user]);

  const applySession = useCallback(
    (res: any) => {
      persist(res.token);
      setUser(res.user ?? null);
      setRoute(res.route ?? null);
      setStatus("authenticated");
      return res;
    },
    [persist],
  );

  const exchange = useCallback(
    async (endpoint: string, body: unknown) => {
      const revision = sessionScope.current.version;
      const res = await client.post(endpoint, body);
      if (revision !== sessionScope.current.version) {
        const e = new Error("Request cancelled.");
        e.name = "AbortError";
        throw e;
      }
      return applySession(res);
    },
    [client, applySession],
  );

  const signIn = useCallback(
    async ({ email, password }: { email: string; password: string }) =>
      exchange("/auth/login", { email, password }),
    [exchange],
  );

  /** Exchange a Google ID token for a session. Not wired to a native sign-in flow yet (M0). */
  const signInWithGoogle = useCallback(
    async (idToken: string) => exchange("/auth/google", { idToken }),
    [exchange],
  );

  /**
   * Starts email/password signup — sends a 6-digit OTP, mints no session yet
   * (that's verifyOtp). See EmailAuthService on the backend.
   */
  const register = useCallback(
    async ({ email, password }: { email: string; password: string }) =>
      client.post("/auth/register", { email, password }),
    [client],
  );

  const verifyOtp = useCallback(
    async ({ email, code }: { email: string; code: string }) =>
      exchange("/auth/verify-otp", { email, code }),
    [exchange],
  );

  const resendOtp = useCallback(
    async ({ email }: { email: string }) =>
      client.post("/auth/resend-otp", { email }),
    [client],
  );

  /** Starts a password reset for an existing account — emails a 6-digit OTP. */
  const forgotPassword = useCallback(
    async ({ email }: { email: string }) =>
      client.post("/auth/forgot-password", { email }),
    [client],
  );

  /**
   * Verifies the reset OTP and sets the new password in one call. Mints no
   * session — the user signs in fresh via signIn() afterward.
   */
  const resetPassword = useCallback(
    async ({
      email,
      code,
      newPassword,
    }: {
      email: string;
      code: string;
      newPassword: string;
    }) => client.post("/auth/reset-password", { email, code, newPassword }),
    [client],
  );

  /**
   * Onboarding completion for a brand-new user. `profile-base` + `complete`
   * are the critical path; role / interests / communities are enrichment,
   * sent best-effort. Ported from frontend/src/state/AuthProvider.jsx —
   * avatar upload is deferred until services/media.ts is ported (M8).
   */
  const finishOnboarding = useCallback(
    async (data: OnboardingData = {}) => {
      const {
        firstName,
        lastName,
        roles = [],
        roleDetails = {},
        interests = [],
        communities = [],
      } = data;

      if (firstName) {
        await client.put("/onboarding/profile-base", {
          firstName,
          ...(lastName ? { lastName } : {}),
        });
      }

      const rolePayload = buildRolePayload(roles[0], roleDetails[roles[0]]);
      if (rolePayload) {
        try {
          await client.post("/onboarding/role", rolePayload);
        } catch {
          /* best-effort */
        }
      }

      try {
        await client.post(
          "/onboarding/interests",
          interests.length >= 3 ? { topics: interests } : { skipped: true },
        );
      } catch {
        /* best-effort */
      }

      const communityIds = communities.filter((id) => UUID_RE.test(String(id)));
      if (communityIds.length) {
        try {
          await client.post("/onboarding/communities", { communityIds });
        } catch {
          /* best-effort */
        }
      }

      await client.post("/onboarding/complete");
      return refresh();
    },
    [client, refresh],
  );

  const setToken = useCallback(
    async (token: string | null) => {
      persist(token);
      return refresh();
    },
    [persist, refresh],
  );

  const clearToken = useCallback(() => {
    persist(null);
    queryClient.clear();
    setUser(null);
    setRoute(null);
    setStatus("anonymous");
  }, [persist, queryClient]);

  expireSession.current = clearToken;

  const signOut = useCallback(() => {
    const token = tokenRef.current;
    if (token) void revokeCurrentSession(API_URL, token).catch(() => {});
    clearToken();
  }, [clearToken]);

  // Load any persisted token once at startup (SecureStore is async, unlike
  // web's synchronous localStorage read), then validate it against /auth/me.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const revision = sessionScope.current.version;
      if (!tokenRef.current) {
        const stored = await readStoredToken();
        if (revision === sessionScope.current.version)
          tokenRef.current = stored;
      }
      if (cancelled) return;
      setBootstrapped(true);
      if (revision !== sessionScope.current.version) return;
      if (tokenRef.current) {
        await refresh().catch(() => {
          /* refresh already resolves auth status on failure. */
        });
      } else {
        setStatus("anonymous");
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      status: bootstrapped ? status : "loading",
      sessionError,
      user,
      route,
      client,
      getToken,
      signIn,
      signInWithGoogle,
      register,
      verifyOtp,
      resendOtp,
      forgotPassword,
      resetPassword,
      finishOnboarding,
      refresh,
      setToken,
      clearToken,
      signOut,
    }),
    [
      bootstrapped,
      sessionError,
      status,
      user,
      route,
      client,
      getToken,
      signIn,
      signInWithGoogle,
      register,
      verifyOtp,
      resendOtp,
      forgotPassword,
      resetPassword,
      finishOnboarding,
      refresh,
      setToken,
      clearToken,
      signOut,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
