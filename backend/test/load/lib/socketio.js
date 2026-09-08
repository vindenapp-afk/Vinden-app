// A minimal Socket.IO v4 client over k6's raw WebSocket API (Stage 10 WS6.1).
//
// k6 cannot run the real socket.io-client — it is a Node/browser bundle and k6
// has neither runtime. The wire protocol is small enough to speak directly, and
// only these frames are needed:
//
//   Engine.IO:  "0"  open (server → client, carries pingInterval/pingTimeout)
//               "2"  ping (server → client)   "3"  pong (client → server)
//   Socket.IO:  "40" CONNECT — payload is the handshake `auth` object
//               "42" EVENT   — payload is ["EVENT_NAME", data]
//
// The gateway reads its token from `handshake.auth.token`, which is exactly the
// object sent in the CONNECT packet, so `40{"token":"..."}` authenticates.

/** Engine.IO endpoint for a Socket.IO server mounted at the origin root. */
export function socketUrl(wsBase) {
  return `${wsBase}/socket.io/?EIO=4&transport=websocket`;
}

/** CONNECT packet carrying the handshake auth payload. */
export function connectFrame(token) {
  return `40${JSON.stringify({ token })}`;
}

/** EVENT packet. */
export function eventFrame(name, data) {
  return `42${JSON.stringify([name, data])}`;
}

/**
 * Classifies an inbound frame. Returns one of:
 *   { type: 'open' }        engine.io handshake complete
 *   { type: 'ping' }        caller must reply with pong()
 *   { type: 'connected' }   namespace joined (server accepted auth)
 *   { type: 'event', name, data }
 *   { type: 'other' }
 */
export function parseFrame(raw) {
  if (typeof raw !== 'string' || raw.length === 0) return { type: 'other' };

  if (raw[0] === '0') return { type: 'open' };
  if (raw[0] === '2') return { type: 'ping' };

  if (raw.startsWith('40')) return { type: 'connected' };

  if (raw.startsWith('42')) {
    try {
      const payload = JSON.parse(raw.slice(2));
      return { type: 'event', name: payload[0], data: payload[1] };
    } catch (e) {
      return { type: 'other' };
    }
  }

  return { type: 'other' };
}

export const PONG = '3';
