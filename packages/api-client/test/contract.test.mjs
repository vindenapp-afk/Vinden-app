// Route contract: every literal API path the clients call must exist on the
// backend, and none of the endpoints removed with messaging, connections,
// text posts and the home feed may be called again.
//
// Scans the shared client (packages/api-client), the web app and the mobile app for
// `client.get('/x')`-style calls, and the NestJS controllers for their routes.
// Static text only; nothing is executed.
//
//   npm test -w packages/api-client
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('../../../', import.meta.url))

function walk(dir, exts, out = []) {
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name === 'dist' || name.startsWith('.')) continue
    const p = join(dir, name)
    if (statSync(p).isDirectory()) walk(p, exts, out)
    else if (exts.some((e) => name.endsWith(e))) out.push(p)
  }
  return out
}

// ---- backend routes ------------------------------------------------------
function backendRoutes() {
  const routes = []
  for (const file of walk(join(ROOT, 'services/api/src/modules'), ['.controller.ts'])) {
    const src = readFileSync(file, 'utf8')
    let prefix = ''
    const re = /@Controller\(\s*(?:'([^']*)')?\s*\)|@(Get|Post|Put|Patch|Delete)\(\s*(?:'([^']*)')?\s*\)/g
    for (const m of src.matchAll(re)) {
      if (m[0].startsWith('@Controller')) { prefix = m[1] ?? ''; continue }
      const path = '/' + [prefix, m[3] ?? ''].filter(Boolean).join('/')
      routes.push({ method: m[2].toUpperCase(), segs: segments(path), file })
    }
  }
  return routes
}

function segments(path) {
  return path.split('/').filter(Boolean)
}

// ---- client calls --------------------------------------------------------
const METHOD = { get: 'GET', post: 'POST', put: 'PUT', patch: 'PATCH', del: 'DELETE' }

function clientCalls() {
  const dirs = ['packages/api-client/src', 'apps/web/src', 'apps/mobile/src', 'apps/mobile/app']
  const calls = []
  const re = /\bclient\s*\.\s*(get|post|put|patch|del)\(\s*([`'"])(\/[^`'"]*)/g
  for (const d of dirs) {
    for (const file of walk(join(ROOT, d), ['.ts', '.tsx', '.js', '.jsx'])) {
      const src = readFileSync(file, 'utf8')
      for (const m of src.matchAll(re)) {
        // Follow `"/works/" + id + "/view"` concatenation: each `+ name` is a
        // path parameter, each `+ "..."` literal is appended as written.
        let path = m[3]
        let rest = src.slice(m.index + m[0].length + 1)
        for (;;) {
          const lit = rest.match(/^\s*\+\s*([`'"])([^`'"]*)\1/)
          const ident = !lit && rest.match(/^\s*\+\s*[A-Za-z_$][\w$.]*(\([^()]*\))?/)
          if (lit) path += lit[2]
          else if (ident) path += '${x}'
          else break
          rest = rest.slice((lit ?? ident)[0].length)
        }
        const raw = path.split('?')[0]
        // `${...}` as a whole segment is a path parameter; one glued to the end
        // of a segment is an optional query suffix (`/feed${qs ? ...`).
        const segs = segments(raw).map((s) => (s.startsWith('${') ? ':param' : s.split('${')[0])).filter(Boolean)
        calls.push({ method: METHOD[m[1]], segs, raw: path, where: relative(ROOT, file).replaceAll('\\', '/') })
      }
    }
  }
  return calls
}

const matches = (route, call) =>
  route.method === call.method &&
  route.segs.length === call.segs.length &&
  route.segs.every((s, i) => s.startsWith(':') || call.segs[i] === ':param' || s === call.segs[i])

const routes = backendRoutes()
const calls = clientCalls()

test('the scan finds the backend routes and the client calls', () => {
  assert.ok(routes.length > 150, `only ${routes.length} backend routes found`)
  assert.ok(calls.length > 100, `only ${calls.length} client calls found`)
})

test('every client call hits an existing backend route', () => {
  const missing = calls.filter((c) => !routes.some((r) => matches(r, c)))
  assert.deepEqual(
    missing.map((c) => `${c.method} ${c.raw}  (${c.where})`),
    [],
  )
})

// Endpoints removed by the jobs-and-work cut. Neither side may have them.
const REMOVED = [
  ['GET', '/feed/home'],
  ['GET', '/conversations'],
  ['POST', '/conversations'],
  ['GET', '/conversations/unread-counts'],
  ['POST', '/conversations/:param/messages'],
  ['GET', '/connections'],
  ['POST', '/connections'],
  ['PATCH', '/connections/:param'],
  ['DELETE', '/connections/:param'],
  ['POST', '/posts'],
  ['PATCH', '/posts/:param'],
  ['POST', '/posts/:param/react'],
  ['DELETE', '/posts/:param/react'],
  ['POST', '/posts/:param/repost'],
  ['PUT', '/devices'],
]

test('removed endpoints are gone from the backend', () => {
  const still = REMOVED.filter(([method, path]) =>
    routes.some((r) => matches(r, { method, segs: segments(path) })),
  )
  assert.deepEqual(still, [])
})

test('no client calls a removed endpoint', () => {
  const used = calls.filter((c) =>
    REMOVED.some(([method, path]) => {
      const segs = segments(path)
      return method === c.method && segs.length === c.segs.length &&
        segs.every((s, i) => s === ':param' || c.segs[i] === ':param' || s === c.segs[i])
    }),
  )
  assert.deepEqual(used.map((c) => `${c.method} ${c.raw} (${c.where})`), [])
})

test('blocking stays reachable without the connections module', () => {
  for (const method of ['POST', 'DELETE']) {
    assert.ok(routes.some((r) => matches(r, { method, segs: ['users', ':param', 'block'] })), `${method} /users/:id/block`)
    assert.ok(calls.some((c) => c.method === method && c.segs.join('/') === 'users/:param/block'), `client ${method} block`)
  }
  assert.ok(calls.some((c) => c.method === 'GET' && c.segs.join('/') === 'settings/blocked'))
})
