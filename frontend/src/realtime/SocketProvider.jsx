/**
 * Socket.IO realtime client — connects to the backend's RealtimeGateway.
 * Ported from the Expo app's `lib/socket.ts`; the RN `AppState` listener is
 * replaced with the browser `visibilitychange` event.
 *
 *   <SocketProvider>            wrap inside <AuthProvider> (needs getToken/status)
 *   useSocket()                 raw socket instance (or null)
 *   useSocketEvent(ev, cb)      subscribe to a server→client event, auto-cleaned
 *   useReconnectSocket()        force a fresh connect
 *
 * The gateway authenticates via `auth.token` (our local JWT — the same one
 * `ClerkService.verifySessionToken` accepts), joins the per-user room, and
 * keeps a Redis presence key alive; this client sends a `ping` every 30s.
 * Transport is websocket-only, matching the gateway.
 */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { io } from "socket.io-client";
import { useAuth } from "../state/AuthProvider.jsx";
import { WS_URL } from "../utils/config.js";
import { useQueryClient } from "@tanstack/react-query";
import { createServerRetry } from "@hatch/api/serverRetry";

const SocketContext = createContext(null);
const ReconnectContext = createContext(() => {});

const MAX_SERVER_RETRIES = 5;
const HEARTBEAT_MS = 30_000;

export function SocketProvider({ children }) {
  const { status, getToken, user, route } = useAuth();
  const queryClient = useQueryClient();
  // The gateway rejects users who have not finished onboarding, and gives up
  // after MAX_SERVER_RETRIES. Connect only once onboarding is done; `route`
  // flips to "home" when finishOnboarding() refreshes, which reconnects.
  const isSignedIn = status === "authenticated" && route !== "onboarding";
  const [socket, setSocket] = useState(null);
  const heartbeatRef = useRef(null);
  const [attempt, setAttempt] = useState(0);

  // getToken identity can change across renders — keep it in a ref so the
  // connect effect's dep list stays stable (avoids a connect/disconnect storm).
  const getTokenRef = useRef(getToken);
  useEffect(() => {
    getTokenRef.current = getToken;
  });

  useEffect(() => {
    if (!isSignedIn) {
      if (heartbeatRef.current) clearInterval(heartbeatRef.current);
      setSocket((prev) => {
        prev?.disconnect();
        return null;
      });
      return;
    }

    let cancelled = false;
    let instance = null;
    const retry = createServerRetry({ maxRetries: MAX_SERVER_RETRIES });

    const connect = async () => {
      const token = await getTokenRef.current().catch(() => null);
      if (cancelled || !token) return;

      instance = io(WS_URL || undefined, {
        transports: ["websocket"],
        path: "/socket.io",
        // Fresh token on every (re)connect attempt.
        auth: (cb) => {
          getTokenRef
            .current()
            .then((t) => cb({ token: t ?? undefined }))
            .catch(() => cb({}));
        },
        reconnectionDelay: 2000,
        reconnectionDelayMax: 10000,
        reconnection: true,
      });

      if (cancelled) {
        instance.disconnect();
        instance = null;
        return;
      }

      // The heartbeat belongs to a *connection*, not to the socket object:
      // it is (re)started on every "connect" and stopped on every "disconnect",
      // otherwise a reconnect leaves presence to lapse after its 60s TTL.
      const stopHeartbeat = () => {
        if (heartbeatRef.current) {
          clearInterval(heartbeatRef.current);
          heartbeatRef.current = null;
        }
      };
      const startHeartbeat = () => {
        stopHeartbeat();
        heartbeatRef.current = setInterval(() => {
          if (!instance?.connected) return;
          // Still up a full heartbeat after "connect": the gateway accepted
          // this session, so restore the retry budget (see serverRetry).
          retry.markStable();
          instance.emit("ping");
        }, HEARTBEAT_MS);
      };

      // socket.io does not auto-reconnect after a *server-initiated* disconnect
      // (handshake rejected during a dependency outage, session evicted). Retry
      // a bounded number of times with backoff. The budget is restored only by
      // a connection that survives a heartbeat, never by "connect" alone (the
      // gateway accepts, then rejects), so a rejected session stops.
      instance.on("disconnect", (reason) => {
        stopHeartbeat();
        if (cancelled) return;
        retry.onDisconnect(reason, () => {
          if (!cancelled && instance && !instance.connected) instance.connect();
        });
      });
      instance.on("connect", () => {
        startHeartbeat();
        if (!cancelled) void queryClient.invalidateQueries();
      });

      setSocket(instance);
    };

    connect();

    const onVisible = () => {
      if (
        document.visibilityState === "visible" &&
        instance &&
        !instance.connected
      ) {
        instance.connect();
      }
    };
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      cancelled = true;
      retry.cancel();
      document.removeEventListener("visibilitychange", onVisible);
      if (heartbeatRef.current) {
        clearInterval(heartbeatRef.current);
        heartbeatRef.current = null;
      }
      instance?.disconnect();
      instance = null;
      setSocket(null);
    };
  }, [isSignedIn, attempt, user?.id, queryClient]);

  const reconnect = useCallback(() => setAttempt((n) => n + 1), []);

  return (
    <ReconnectContext.Provider value={reconnect}>
      <SocketContext.Provider value={socket}>{children}</SocketContext.Provider>
    </ReconnectContext.Provider>
  );
}

export function useSocket() {
  return useContext(SocketContext);
}

export function useReconnectSocket() {
  return useContext(ReconnectContext);
}

/**
 * Subscribe to a server-emitted event. The callback is auto-removed on unmount
 * and re-bound when the socket instance changes.
 */
export function useSocketEvent(event, callback) {
  const socket = useSocket();
  const cbRef = useRef(callback);
  // Refs are written after commit, not during render, so a render React discards
  // can never leave the handler pointing at a callback that was never committed.
  useLayoutEffect(() => {
    cbRef.current = callback;
  });

  useEffect(() => {
    if (!socket) return undefined;
    const handler = (...args) => cbRef.current?.(...args);
    socket.on(event, handler);
    return () => socket.off(event, handler);
  }, [socket, event]);
}

/** Emit a client→server event when a socket is connected. Returns a fn or null. */
export function useSocketEmit() {
  const socket = useSocket();
  return useCallback(
    (event, data) => {
      if (socket?.connected) socket.emit(event, data);
    },
    [socket],
  );
}
