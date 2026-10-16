// Bounded reconnects after a *server-initiated* socket.io disconnect, shared by
// the web and Expo SocketProviders.
//
// socket.io retries transport failures itself but never an "io server
// disconnect". The realtime gateway accepts the transport and only then
// rejects (missing/suspended/not-onboarded user, revoked session, dependency
// outage) in an async handleConnection, so a rejected client always sees
// "connect" right before the disconnect. The budget must therefore NOT be
// restored on "connect" (doing so made the cap unreachable: one handshake and
// one full refetch every 5 s, indefinitely). Callers restore it with
// markStable() once a connection is proven healthy: the providers do that on
// the first heartbeat a connection survives (HEARTBEAT_MS).
//
// With maxRetries = 5, a rejected session makes at most 6 handshakes: the
// original connection plus 5 retries after 5, 10, 20, 30 and 30 s.

export interface ServerRetryOptions {
  maxRetries: number;
  baseDelayMs?: number;
  maxDelayMs?: number;
}

export function createServerRetry({ maxRetries, baseDelayMs = 5_000, maxDelayMs = 30_000 }: ServerRetryOptions) {
  let retries = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  return {
    /** Call from the socket's "disconnect" handler. Schedules `reconnect` for a server-initiated disconnect while budget remains. */
    onDisconnect(reason: string, reconnect: () => void) {
      if (reason !== "io server disconnect" || retries >= maxRetries) return;
      const delay = Math.min(maxDelayMs, baseDelayMs * 2 ** retries);
      retries += 1;
      clearTimeout(timer);
      timer = setTimeout(reconnect, delay);
    },
    /** The current connection has proven healthy: restore the full budget. */
    markStable() {
      retries = 0;
    },
    /** Drop any pending retry (provider cleanup). */
    cancel() {
      clearTimeout(timer);
      timer = undefined;
    },
    get retries() {
      return retries;
    },
  };
}

export type ServerRetry = ReturnType<typeof createServerRetry>;
