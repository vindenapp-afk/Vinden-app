// WebSocket connect storm (Stage 10 WS6.1).
//
// Models the worst realistic arrival pattern: everyone reopening the app at
// once — after a deploy, a push notification, or a mobile network flapping. The
// failure this hunts is not slow messages, it is the handshake itself: every
// connect costs a Clerk verification, a user lookup, a `presence:` write, and a
// room join, and the gateway holds one Redis adapter subscription per node.
//
// Ramps to 5,000 concurrent sockets per the Stage 10 NFR. That needs headroom
// on both sides — see docs/DEVELOPMENT.md and the historical load-test reference for file-descriptor and ephemeral
// port limits that will otherwise cap the run well below target.

import ws from 'k6/ws';
import { check, sleep } from 'k6';
import { Trend, Rate, Counter } from 'k6/metrics';
import { WS_URL, PROFILE } from './lib/config.js';
import { tokenFor, userIndex } from './lib/auth.js';
import { socketUrl, connectFrame, parseFrame, PONG } from './lib/socketio.js';

const handshakeDuration = new Trend('ws_handshake_ms', true);
const handshakeSuccess = new Rate('ws_handshake_success');
const rejected = new Counter('ws_rejected');

// Smoke keeps this small enough to run in CI; the real storm is opt-in.
const PEAK = PROFILE === 'smoke' ? 50 : 5000;

export const options = {
  scenarios: {
    storm: {
      executor: 'ramping-vus',
      stages:
        PROFILE === 'smoke'
          ? [{ duration: '30s', target: PEAK }]
          : [
              // Deliberately steeper than a normal ramp — a gradual climb lets
              // the server amortise work a real thundering herd would not.
              { duration: '1m', target: 1000 },
              { duration: '2m', target: PEAK },
              { duration: '3m', target: PEAK }, // hold: do sockets survive?
              { duration: '1m', target: 0 },
            ],
      tags: { scenario: 'storm' },
    },
  },
  thresholds: {
    ws_handshake_success: ['rate>0.99'],
    // Connect is a login, not a page read — a wider budget than the REST NFR.
    ws_handshake_ms: ['p(95)<2000'],
  },
};

// How long a socket stays up once connected. Holding matters: a run where every
// socket connects and immediately drops never reaches PEAK concurrency.
const HOLD_SECONDS = PROFILE === 'smoke' ? 20 : 120;

export default function () {
  const token = tokenFor(userIndex());
  const start = Date.now();

  const res = ws.connect(socketUrl(WS_URL), {}, function (socket) {
    let connected = false;

    socket.on('message', (raw) => {
      const frame = parseFrame(raw);

      if (frame.type === 'open') {
        socket.send(connectFrame(token));
      } else if (frame.type === 'ping') {
        socket.send(PONG);
      } else if (frame.type === 'connected') {
        connected = true;
        handshakeSuccess.add(true);
        handshakeDuration.add(Date.now() - start);

        // Heartbeat, matching the app client — this is what keeps presence warm
        // and exercises the throttled last_active_at write under load.
        socket.setInterval(() => socket.send('42["ping",{}]'), 25000);
      }
    });

    socket.on('close', () => {
      if (!connected) {
        // Closed before the namespace was joined: auth rejected or the server
        // shed the connection. Either way it is a failed handshake.
        handshakeSuccess.add(false);
        rejected.add(1);
      }
    });

    socket.setTimeout(() => socket.close(), HOLD_SECONDS * 1000);
  });

  check(res, { 'ws upgrade 101': (r) => r && r.status === 101 });

  sleep(1);
}
