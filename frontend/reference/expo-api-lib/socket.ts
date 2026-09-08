/**
 * Socket.IO real-time client — connects to the backend's RealtimeGateway.
 *
 * Provides a React context + hooks:
 *   <SocketProvider>        — wrap inside ClerkProvider (needs getToken)
 *   useSocket()             — raw socket ref (rarely needed)
 *   useSocketEvent(ev, cb)  — subscribe to a server→client event, auto-cleans on unmount
 *
 * The gateway authenticates via `auth.token` (Clerk session JWT), joins the
 * user's per-user room, and keeps a Redis presence key alive. This client
 * sends a `ping` heartbeat every 30s to extend that 60s TTL.
 *
 * Transport is websocket-only (no long-polling) — matches the gateway's CORS
 * and avoids the HTTP-upgrade dance on mobile.
 */
import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { AppState, type AppStateStatus } from 'react-native';
import { io, type Socket } from 'socket.io-client';
import { useAuth } from '@clerk/clerk-expo';

type ServerToClientEvents = {
  MESSAGE_NEW: (data: any) => void;
  MESSAGE_UPDATED: (data: any) => void;
  MESSAGE_DELETED: (data: any) => void;
  CONVERSATION_NEW: (data: any) => void;
  CONVERSATION_UPDATED: (data: any) => void;
  NOTIFICATION_BADGE: (data: { category: string; unreadCounts: Record<string, number> }) => void;
  TYPING: (data: { conversationId: string; userId: string; isTyping: boolean }) => void;
  READ_UPDATED: (data: any) => void;
  UNREAD_COUNTS: (data: { conversations: Record<string, number>; total: number }) => void;
  pong: (data: { timestamp: string }) => void;
  ERROR: (data: { code: string; message?: string }) => void;
};

type ClientToServerEvents = {
  ping: () => void;
  CONVERSATION_OPEN: (data: { conversationId: string }) => void;
  CONVERSATION_CLOSE: (data: { conversationId: string }) => void;
  NEW_MESSAGE_SUBMIT: (data: any) => void;
  MESSAGES_DELIVERED: (data: { conversationId: string; lastMessageId: string }) => void;
  TYPING_START: (data: { conversationId: string }) => void;
  TYPING_STOP: (data: { conversationId: string }) => void;
};

export type HatchSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

const SocketContext = createContext<HatchSocket | null>(null);
const ReconnectContext = createContext<() => void>(() => {});

const API_URL = process.env.EXPO_PUBLIC_API_URL || 'http://localhost:3000';
const WS_URL = API_URL.replace(/\/api\/v1$/, '');

const HEARTBEAT_MS = 30_000;

export function SocketProvider({ children }: { children: React.ReactNode }) {
  const { getToken, isSignedIn } = useAuth();
  const [socket, setSocket] = useState<HatchSocket | null>(null);
  const heartbeatRef = useRef<ReturnType<typeof setInterval> | null>(null);
  // Bumping this re-runs the connect effect — used by reconnectSocket() once
  // onboarding completes (see the server-rejection note below).
  const [attempt, setAttempt] = useState(0);

  // ⚠ Clerk's useAuth() returns a NEW getToken identity on most renders, so it
  // must NOT be an effect dependency: the effect calls setSocket, which renders,
  // which changes getToken, which re-runs the effect — "Maximum update depth
  // exceeded", and a connect/disconnect storm against the gateway. Hold it in a
  // ref so the callback is always current while the dep list stays stable.
  const getTokenRef = useRef(getToken);
  useEffect(() => {
    getTokenRef.current = getToken;
  });

  useEffect(() => {
    if (!isSignedIn) {
      if (heartbeatRef.current) clearInterval(heartbeatRef.current);
      // Functional update: returning null when it is already null lets React
      // bail out instead of scheduling another render.
      setSocket((prev) => {
        prev?.disconnect();
        return null;
      });
      return;
    }

    let cancelled = false;
    let instance: HatchSocket | null = null;

    const connect = async () => {
      const token = await getTokenRef.current().catch(() => null);
      if (cancelled || !token) return;

      instance = io(WS_URL, {
        transports: ['websocket'],
        // A function, not a static object: Socket.IO calls this fresh immediately
        // before EVERY (re)connection attempt — initial connect and every retry —
        // so a token that went stale while the app was backgrounded (mobile OSes
        // drop the socket the instant the app backgrounds; that part is normal)
        // never gets reused on reconnect. Fixes a race where the client's own
        // internal reconnect timer fired on foreground before the AppState
        // listener below had a chance to refresh the cached token.
        auth: (cb: (data: { token?: string }) => void) => {
          getTokenRef
            .current()
            .then((t) => cb({ token: t ?? undefined }))
            .catch(() => cb({}));
        },
        reconnectionDelay: 2000,
        reconnectionDelayMax: 10000,
        reconnection: true,
      }) as HatchSocket;

      // The effect may have been torn down while getToken() was in flight.
      if (cancelled) {
        instance.disconnect();
        instance = null;
        return;
      }

      instance.on('connect', () => {
        console.log('[ws] connected', instance!.id);
      });
      instance.on('disconnect', (reason) => {
        console.log('[ws] disconnected:', reason);
        // 'io server disconnect' is the gateway rejecting us on purpose — most
        // often because onboarding isn't finished yet (RealtimeGateway
        // handleConnection), but also for a bad token or a suspended account.
        // socket.io deliberately does not auto-reconnect from this reason, and
        // we must not either: the answer is always "retry later", never "retry
        // now". reconnectSocket() is the explicit re-entry point.
        if (reason === 'io server disconnect' && heartbeatRef.current) {
          clearInterval(heartbeatRef.current);
          heartbeatRef.current = null;
        }
      });
      instance.on('connect_error', (err) => {
        // No manual token refresh needed here — the `auth` callback above
        // already fetches a fresh token before Socket.IO's next automatic
        // reconnect attempt.
        console.log('[ws] connect_error:', err.message);
      });

      setSocket(instance);

      heartbeatRef.current = setInterval(() => {
        if (instance?.connected) instance.emit('ping');
      }, HEARTBEAT_MS);
    };

    connect();

    const sub = AppState.addEventListener('change', (state: AppStateStatus) => {
      // 'io server disconnect' (see the disconnect handler above) is the one
      // case Socket.IO won't auto-retry, so foregrounding still needs an
      // explicit connect() — the `auth` callback fetches the token at that point.
      if (state === 'active' && instance && !instance.connected) {
        instance.connect();
      }
    });

    return () => {
      cancelled = true;
      sub.remove();
      if (heartbeatRef.current) {
        clearInterval(heartbeatRef.current);
        heartbeatRef.current = null;
      }
      instance?.disconnect();
      instance = null;
      setSocket(null);
    };
  }, [isSignedIn, attempt]);

  return React.createElement(
    ReconnectContext.Provider,
    { value: React.useCallback(() => setAttempt((n) => n + 1), []) },
    React.createElement(SocketContext.Provider, { value: socket }, children),
  );
}

export function useSocket(): HatchSocket | null {
  return useContext(SocketContext);
}

/**
 * Force a fresh connection attempt. Call this after onboarding completes — the
 * gateway refuses to connect a user with `isOnboardingComplete = false`, and
 * that rejection is terminal ('io server disconnect' does not auto-reconnect),
 * so without this the user has no realtime until the app is restarted.
 */
export function useReconnectSocket(): () => void {
  return useContext(ReconnectContext);
}

/**
 * Subscribe to a server-emitted event. The callback is auto-removed on unmount
 * and re-bound when the socket instance or callback identity changes.
 */
export function useSocketEvent<E extends keyof ServerToClientEvents>(
  event: E,
  callback: ServerToClientEvents[E],
) {
  const socket = useSocket();
  const cbRef = useRef(callback);
  cbRef.current = callback;

  useEffect(() => {
    if (!socket) return;
    const handler = (...args: any[]) => (cbRef.current as any)(...args);
    socket.on(event, handler as any);
    return () => {
      socket.off(event, handler as any);
    };
  }, [socket, event]);
}
