import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { API_URL, DEV_TOKEN } from "../utils/config.js";
import { revokeCurrentSession } from "@hatch/api/identity";
import { useQueryClient } from "@tanstack/react-query";
import { createApiClient, createSessionScope } from "../services/client.js";
import { ApiError } from "../services/ApiError.js";
import { uploadMedia } from "../services/media.js";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const httpsUrl = (v) => {
  const s = String(v ?? "").trim();
  if (!s) return undefined;
  return /^https?:\/\//i.test(s) ? s : `https://${s}`;
};
const clean = (obj) => {
  const out = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined && v !== null && v !== "") out[k] = v;
  }
  return out;
};

const numOrUndef = (v) => {
  const n = Number(String(v ?? "").replace(/[^\d.]/g, ""));
  return Number.isFinite(n) && n > 0 ? n : undefined;
};

/**
 * Build the `POST /onboarding/role` body from an OnboardingFlow role + its
 * detail values. Field ids in `src/data/roleForms.js` are aligned 1:1 with the
 * backend `roleSchema`, so this is a whitelist-and-coerce, not a remap. Returns
 * null when a role's required fields aren't all present (the call is skipped,
 * not 422'd — role is enrichment, off the critical path).
 */
function buildRolePayload(role, rd = {}) {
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
    // The schema requires field/year/degree for the two college levels.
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

/**
 * Auth for the web SPA. Backed by the backend's local JWT auth
 * (`POST /auth/login` — email/password admin now, Google later). The bearer
 * token is kept in `localStorage`; `getToken()` hands it to the API client.
 *
 * `useAuth()` shape:
 *   { status, user, route, getToken, signIn, finishOnboarding, refresh, signOut,
 *     setToken, clearToken }
 *   status : 'loading' | 'anonymous' | 'authenticated'
 *   user   : the `/auth/me` user payload or null
 *   route  : 'onboarding' | 'home' | null  (backend routing decision)
 */

const TOKEN_KEY = "hatch:auth-token";
const AuthContext = createContext(null);

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within <AuthProvider>");
  return ctx;
}

function readStoredToken() {
  try {
    return window.localStorage.getItem(TOKEN_KEY) || null;
  } catch {
    return null;
  }
}

export function AuthProvider({ children }) {
  const queryClient = useQueryClient();
  const sessionScope = useRef(createSessionScope());
  const expireSession = useRef(() => {});
  const [sessionError, setSessionError] = useState(null);
  const [sessionRateLimited, setSessionRateLimited] = useState(false);
  const tokenRef = useRef(readStoredToken() || DEV_TOKEN || null);
  const [status, setStatus] = useState(
    tokenRef.current ? "loading" : "anonymous",
  );
  const [user, setUser] = useState(null);
  const [route, setRoute] = useState(null);

  const getToken = useCallback(async () => tokenRef.current, []);

  const client = useMemo(
    () =>
      createApiClient({
        baseUrl: API_URL,
        getToken,
        getSessionSignal: () => sessionScope.current.signal,
        onUnauthorized: () => expireSession.current(),
        // Sliding session: swap the stored token in place. Deliberately NOT
        // persist(): that advances the session scope and clears the query cache.
        onSessionRenewed: (token) => {
          tokenRef.current = token;
          try {
            window.localStorage.setItem(TOKEN_KEY, token);
          } catch {
            /* storage blocked — the in-memory token still works for this tab */
          }
        },
      }),
    [getToken],
  );

  const persist = useCallback(
    (token) => {
      sessionScope.current.advance();
      queryClient.clear();
      setSessionError(null);
      setSessionRateLimited(false);
      tokenRef.current = token || null;
      try {
        if (token) window.localStorage.setItem(TOKEN_KEY, token);
        else window.localStorage.removeItem(TOKEN_KEY);
      } catch {
        /* localStorage unavailable — token still lives in the ref for this tab */
      }
    },
    [queryClient],
  );

  const refresh = useCallback(async () => {
    const revision = sessionScope.current.version;
    setSessionError(null);
    setSessionRateLimited(false);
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
      // A 429 is not a connection problem: say so, so the user waits
      // instead of checking their network.
      const rateLimited = err instanceof ApiError && err.isRateLimited;
      setSessionRateLimited(rateLimited);
      setSessionError(
        rateLimited
          ? "Too many requests right now. Wait a minute, then try again. Your saved session is kept."
          : err instanceof Error
            ? err.message
            : "Could not restore your session.",
      );
      setStatus(user ? "authenticated" : "unavailable");
      throw err;
    }
  }, [client, persist, user]);

  const applySession = useCallback(
    (res) => {
      persist(res.token);
      setUser(res.user ?? null);
      setRoute(res.route ?? null);
      setStatus("authenticated");
      return res;
    },
    [persist],
  );

  const exchange = useCallback(
    async (endpoint, body) => {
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
    async ({ email, password }) => exchange("/auth/login", { email, password }),
    [exchange],
  );

  /** Exchange a Google ID token (from Google Identity Services) for a session. */
  const signInWithGoogle = useCallback(
    async (idToken) => exchange("/auth/google", { idToken }),
    [exchange],
  );

  const register = useCallback((body) => client.post('/auth/register', body), [client]);
  const verifyOtp = useCallback((body) => exchange('/auth/verify-otp', body), [exchange]);
  const resendOtp = useCallback((body) => client.post('/auth/resend-otp', body), [client]);
  const forgotPassword = useCallback((body) => client.post('/auth/forgot-password', body), [client]);
  const resetPassword = useCallback((body) => client.post('/auth/reset-password', body), [client]);

  /**
   * Onboarding completion for a brand-new user. `profile-base` + `complete` are
   * the critical path (they assign the username the profile routes need and
   * flip `isOnboardingComplete`); role / interests / communities are enrichment
   * and are sent best-effort — a 422 on one of them must not block finishing.
   */
  const finishOnboarding = useCallback(
    async (data = {}) => {
      const {
        firstName,
        lastName,
        avatarFile,
        roles = [],
        roleDetails = {},
        interests = [],
        communities = [],
      } = data;

      let avatarMediaId;
      if (avatarFile) {
        try {
          avatarMediaId = (await uploadMedia(client, avatarFile, "avatar"))
            .mediaId;
        } catch {
          /* non-fatal — finish without an avatar */
        }
      }

      if (firstName) {
        await client.put("/onboarding/profile-base", {
          firstName,
          ...(lastName ? { lastName } : {}),
          ...(avatarMediaId ? { avatarMediaId } : {}),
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
    (token) => {
      persist(token);
      return refresh();
    },
    [persist, refresh],
  );

  const clearToken = useCallback(() => {
    persist(null);
    setUser(null);
    setRoute(null);
    setStatus("anonymous");
  }, [persist]);

  expireSession.current = clearToken;

  const signOut = useCallback(() => {
    const token = tokenRef.current;
    if (token) void revokeCurrentSession(API_URL, token).catch(() => {});
    // Start the next sign-in (maybe another account) on the landing page,
    // not on the screen the previous user left open. The router remounts
    // after sign-in and reads this URL.
    try {
      window.history.replaceState(null, "", "/");
    } catch {
      /* history unavailable: keep the current URL */
    }
    clearToken();
  }, [clearToken]);

  // Validate a persisted / env token on first mount.
  useEffect(() => {
    if (tokenRef.current) void refresh().catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const value = useMemo(
    () => ({
      status,
      sessionError,
      sessionRateLimited,
      user,
      route,
      getToken,
      client,
      signIn,
      signInWithGoogle,
      register, verifyOtp, resendOtp, forgotPassword, resetPassword,
      finishOnboarding,
      refresh,
      setToken,
      clearToken,
      signOut,
    }),
    [
      status,
      sessionError,
      sessionRateLimited,
      client,
      user,
      route,
      getToken,
      signIn,
      signInWithGoogle,
      register, verifyOtp, resendOtp, forgotPassword, resetPassword,
      finishOnboarding,
      refresh,
      setToken,
      clearToken,
      signOut,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
