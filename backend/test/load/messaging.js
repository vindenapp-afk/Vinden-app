// Messaging send + WS receipt timing (Stage 10 WS6.1).
//
// The NFR that matters for chat is not "how fast does POST /messages return" —
// it is "how long until the other person sees it". Those are different numbers:
// the REST call returns as soon as the row is committed, while delivery also
// crosses the Redis adapter and the recipient's socket.
//
// So each VU does both jobs: it holds an open socket as its own user AND posts
// messages into the shared group conversation. Because the emitter sends
// MESSAGE_NEW to recipients only (never the sender), a VU's socket receives the
// messages *other* VUs sent. Every message body carries the sender's timestamp,
// and since all VUs share one k6 process there is a single clock — so
// `now - sentAt` on receipt is a true end-to-end latency, not a round-trip
// approximation.

import http from 'k6/http';
import ws from 'k6/ws';
import { check, sleep } from 'k6';
import { Trend, Counter, Rate } from 'k6/metrics';
import { BASE_URL, WS_URL, CONVERSATION_ID, thresholdsFor, PROFILE, stages } from './lib/config.js';
import { withAuth, tokenFor, userIndex } from './lib/auth.js';
import { checkOk } from './lib/checks.js';
import { socketUrl, connectFrame, parseFrame, PONG } from './lib/socketio.js';

const messageE2E = new Trend('message_e2e_ms', true);
const wsConnectDuration = new Trend('ws_connect_ms', true);
const messagesReceived = new Counter('ws_messages_received');
const wsConnectSuccess = new Rate('ws_connect_success');

export const options = {
  scenarios: {
    messaging: {
      executor: 'ramping-vus',
      stages: stages(),
      tags: { scenario: 'messaging' },
    },
  },
  thresholds: thresholdsFor('messaging', {
    // Defined by this script (see the Trend above), so it belongs here rather
    // than in the shared set — k6 rejects a threshold on an unknown metric.
    message_e2e_ms: ['p(95)<1000'],
  }),
};

// How long each VU holds its socket open, sending on a timer.
const SESSION_SECONDS = PROFILE === 'smoke' ? 20 : 60;
const SEND_INTERVAL_MS = 2000;

export function setup() {
  if (!CONVERSATION_ID) {
    throw new Error(
      'LOAD_CONVERSATION_ID is not set. Run `npx ts-node scripts/seed-load-users.ts` and export ' +
        'the LOAD_CONVERSATION_ID it prints.',
    );
  }
  return {};
}

export default function () {
  const index = userIndex();
  const token = tokenFor(index);
  const restOpts = withAuth({ tags: { scenario: 'messaging' } }, index);
  const connectStart = Date.now();

  const res = ws.connect(socketUrl(WS_URL), {}, function (socket) {
    let connected = false;
    let sendTimer = null;

    socket.on('open', () => {
      // Engine.IO opens first; the Socket.IO CONNECT (with auth) follows once
      // the server's open packet arrives.
    });

    socket.on('message', (raw) => {
      const frame = parseFrame(raw);

      switch (frame.type) {
        case 'open':
          socket.send(connectFrame(token));
          break;

        case 'ping':
          // Missing the pong means the server drops the socket mid-run and the
          // scenario silently stops measuring delivery.
          socket.send(PONG);
          break;

        case 'connected': {
          connected = true;
          wsConnectSuccess.add(true);
          wsConnectDuration.add(Date.now() - connectStart);

          // Start sending only after the socket is live, so a message can never
          // be delivered before any VU is listening for it.
          sendTimer = socket.setInterval(() => {
            sendMessage(restOpts);
          }, SEND_INTERVAL_MS);
          break;
        }

        case 'event': {
          if (frame.name !== 'MESSAGE_NEW') break;
          messagesReceived.add(1);

          const sentAt = extractSentAt(frame.data);
          // Only messages this suite produced carry a parseable stamp; anything
          // else (a real user, a leftover fixture row) is skipped rather than
          // recorded as a wild latency.
          if (sentAt !== null) messageE2E.add(Date.now() - sentAt);
          break;
        }
      }
    });

    socket.on('error', (e) => {
      // A normal close during teardown surfaces here on some k6 builds.
      if (e && e.error && e.error() !== 'websocket: close sent') {
        wsConnectSuccess.add(false);
      }
    });

    socket.setTimeout(() => {
      if (sendTimer) socket.clearInterval(sendTimer);
      if (!connected) wsConnectSuccess.add(false);
      socket.close();
    }, SESSION_SECONDS * 1000);
  });

  check(res, { 'ws handshake 101': (r) => r && r.status === 101 });

  sleep(1);
}

/** Posts one message stamped with the current time. */
function sendMessage(restOpts) {
  const body = JSON.stringify({
    contentType: 'text',
    contentBody: `loadtest|${Date.now()}|vu=${__VU}`,
    clientGeneratedNonce: `${__VU}-${__ITER}-${Date.now()}`,
  });

  // 429 is the messaging rate limiter (30/60s) doing its job, not a failure —
  // checkOk counts it without failing the run.
  checkOk(http.post(`${BASE_URL}/conversations/${CONVERSATION_ID}/messages`, body, restOpts));
}

/** Pulls the embedded send timestamp back out of a MESSAGE_NEW payload. */
function extractSentAt(data) {
  if (!data || typeof data.contentBody !== 'string') return null;
  const parts = data.contentBody.split('|');
  if (parts.length < 2 || parts[0] !== 'loadtest') return null;
  const ts = Number(parts[1]);
  return Number.isFinite(ts) ? ts : null;
}
