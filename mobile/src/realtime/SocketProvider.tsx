/**
 * Socket.IO realtime client — connects to the backend's RealtimeGateway.
 * Ported from frontend/src/realtime/SocketProvider.jsx, which itself ported
 * the old Expo app's `lib/socket.ts`. That web port swapped RN's `AppState`
 * for the browser's `visibilitychange` event; this file swaps it back.
 *
 *   <SocketProvider>            wrap inside <AuthProvider> (needs getToken/status)
 *   useSocket()                 raw socket instance (or null)
 *   useSocketEvent(ev, cb)      subscribe to a server→client event, auto-cleaned
 *   useReconnectSocket()        force a fresh connect (call after onboarding)
 *
 * The gateway authenticates via `auth.token` (the same local JWT REST calls
 * use), joins the per-user room, and keeps a Redis presence key alive; this
 * client sends a `ping` every 30s. Transport is websocket-only, matching the
 * gateway's default Socket.IO path (`/socket.io`).
 */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { AppState, type AppStateStatus } from "react-native";
import { io, type Socket } from "socket.io-client";
import { useAuth } from "../state/AuthProvider";
import { WS_URL } from "../utils/config";
import { useQueryClient } from "@tanstack/react-query";

const SocketContext = createContext<Socket | null>(null);
const ReconnectContext = createContext<() => void>(() => {});

const HEARTBEAT_MS = 30_000;

export function SocketProvider({ children }: { children: ReactNode }) {
  const { status, getToken, user } = useAuth();
  const queryClient = useQueryClient();
  const isSignedIn = status === "authenticated";
  const [socket, setSocket] = useState<Socket | null>(null);
  const heartbeatRef = useRef<ReturnType<typeof setInterval> | null>(null);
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
    let instance: Socket | null = null;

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

      instance.on("disconnect", (reason) => {
        // The gateway rejecting us on purpose ('io server disconnect') does not
        // auto-reconnect — reconnectSocket() is the explicit re-entry point.
        if (reason === "io server disconnect" && heartbeatRef.current) {
          clearInterval(heartbeatRef.current);
          heartbeatRef.current = null;
        }
      });
      instance.on("connect", () => {
        if (!cancelled) void queryClient.invalidateQueries();
      });

      setSocket(instance);

      heartbeatRef.current = setInterval(() => {
        if (instance?.connected) instance.emit("ping");
      }, HEARTBEAT_MS);
    };

    connect();

    const onAppStateChange = (next: AppStateStatus) => {
      if (next === "active" && instance && !instance.connected) {
        instance.connect();
      }
    };
    const subscription = AppState.addEventListener("change", onAppStateChange);

    return () => {
      cancelled = true;
      subscription.remove();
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
export function useSocketEvent(
  event: string,
  callback: (...args: any[]) => void,
) {
  const socket = useSocket();
  const cbRef = useRef(callback);
  cbRef.current = callback;

  useEffect(() => {
    if (!socket) return undefined;
    const handler = (...args: any[]) => cbRef.current?.(...args);
    socket.on(event, handler);
    return () => {
      socket.off(event, handler);
    };
  }, [socket, event]);
}

/** Emit a client→server event when a socket is connected. Returns a stable fn. */
export function useSocketEmit() {
  const socket = useSocket();
  return useCallback(
    (event: string, data?: unknown) => {
      if (socket?.connected) socket.emit(event, data);
    },
    [socket],
  );
}
