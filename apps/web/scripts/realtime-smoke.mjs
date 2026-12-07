/**
 * Two-user realtime smoke — proves M7's "two browsers exchange messages live"
 * claim without a browser.
 *
 * Connects two Socket.IO clients (seeded users `ada` + `grace`) to the running
 * gateway, has one send a DM over REST, and asserts the OTHER's socket receives
 * a live `MESSAGE_NEW` — plus that the REST inbox reflects the unread bump.
 *
 * Prereqs: the dev stack up (`docker compose ... up -d`), the API seeded
 * (`npx prisma db seed`), the API running (`npm run dev`), and
 * `LOAD_TEST_AUTH_BYPASS=true` in services/api/.env.development (dev-only; the
 * bypass turns `Bearer loadtest:<clerk_id>` into a passwordless login).
 *
 *   node apps/web/scripts/realtime-smoke.mjs
 */
import { io } from 'socket.io-client'

const API = process.env.API_URL || 'http://localhost:3000/api/v1'
const WS = process.env.WS_URL || 'http://localhost:3000'
const A = 'loadtest:demo_ada'
const B = 'loadtest:demo_grace'

const api = (token, path, opts = {}) =>
  fetch(`${API}${path}`, {
    ...opts,
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json', ...(opts.headers || {}) },
  }).then(async (r) => {
    const body = await r.text()
    if (!r.ok) throw new Error(`${opts.method || 'GET'} ${path} → ${r.status} ${body}`)
    return body ? JSON.parse(body) : {}
  })

const connect = (token) =>
  new Promise((resolve, reject) => {
    const s = io(WS, { transports: ['websocket'], path: '/socket.io', auth: { token } })
    s.on('connect', () => resolve(s))
    s.on('connect_error', reject)
    setTimeout(() => reject(new Error(`socket connect timeout for ${token}`)), 8000)
  })

const waitFor = (socket, event, predicate, ms = 8000) =>
  new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`timed out waiting for ${event}`)), ms)
    socket.on(event, (data) => {
      if (!predicate || predicate(data)) {
        clearTimeout(t)
        resolve(data)
      }
    })
  })

const ok = (msg) => console.log(`  ✓ ${msg}`)

async function main() {
  console.log('two-user realtime smoke')

  // 1. Both users online.
  const [sa, sb] = await Promise.all([connect(A), connect(B)])
  ok('ada + grace sockets connected')

  // 2. Resolve grace's user id, open a DM ada → grace.
  const graceMe = await api(B, '/auth/me')
  const graceId = graceMe.user.id
  const conv = await api(A, '/conversations', {
    method: 'POST',
    body: JSON.stringify({ type: 'direct', targetUserId: graceId }),
  })
  const conversationId = conv.conversation?.id ?? conv.conversationId
  if (!conversationId) throw new Error(`no conversation id in ${JSON.stringify(conv)}`)
  ok(`DM conversation ${conversationId}`)

  // 3. grace opens the thread; ada sends; grace's socket must see MESSAGE_NEW.
  sb.emit('CONVERSATION_OPEN', { conversationId })
  const body = `realtime smoke ${Date.now()}`
  const live = waitFor(sb, 'MESSAGE_NEW', (d) => {
    const m = d?.message ?? d
    return m?.conversationId === conversationId && m?.contentBody === body
  })
  await api(A, `/conversations/${conversationId}/messages`, {
    method: 'POST',
    body: JSON.stringify({ contentType: 'text', contentBody: body }),
  })
  await live
  ok('grace received MESSAGE_NEW live')

  // 4. grace's REST inbox reflects the unread bump.
  const counts = await api(B, '/conversations/unread-counts')
  const unread = counts.conversations?.[conversationId] ?? 0
  if (unread < 1) throw new Error(`expected unread ≥ 1 for grace, got ${unread}`)
  ok(`grace inbox unread = ${unread}`)

  // 5. grace fetches history and the message is there.
  const hist = await api(B, `/conversations/${conversationId}/messages`)
  if (!(hist.messages ?? []).some((m) => m.contentBody === body)) {
    throw new Error('sent message not in grace history')
  }
  ok('message present in grace history')

  sa.close()
  sb.close()
  console.log('\nPASS — realtime message exchange works end to end.')
  process.exit(0)
}

main().catch((err) => {
  console.error(`\nFAIL — ${err.message}`)
  process.exit(1)
})
