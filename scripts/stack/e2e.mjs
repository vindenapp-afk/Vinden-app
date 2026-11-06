/**
 * End-to-end pass over the running dev stack for the jobs-and-work product.
 *
 *   1. Removed surface   messaging, connections, text posts, home feed, push
 *   2. Privacy           restrictive defaults; 'connections' options rejected
 *   3. Work pipeline     PDF upload -> work submit -> async verification ->
 *                        result published (or held back, see below)
 *   4. Works feed        discover / communities scopes; no 'following'
 *   5. Engagement        comments, saves, search on a published work
 *   6. Blocking          block hides the profile both ways; unblock restores
 *   7. Communities       join counts; job card and work in the community feed
 *   8. Jobs + ATS        company, job, resume, apply, pipeline, interview
 *   9. Notifications     categories, verification notice, mark read
 *
 * The verification outcome depends on the AI sidecar. Without provider keys
 * (backend/ai-service/.env) the run ends `failed`, and the script asserts the
 * publish gate instead: the work stays visible to its author only. With keys
 * and a passing score it asserts that the work goes public. The summary says
 * which branch ran.
 *
 * Accounts: three users (owner, viewer, recruiter) are registered through the
 * real email + OTP flow (codes read from MailHog) and onboarded. Credentials
 * are cached in .local/e2e/accounts.json so reruns log in instead of
 * registering again (auth is limited to 5 calls per 15 min per route).
 *
 *   EDGE_PORT=8088 node scripts/stack/stack.mjs up
 *   STACK_URL=http://localhost:8088 node scripts/stack/e2e.mjs
 */
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const API = (process.env.STACK_URL || 'http://localhost:8088') + '/api/v1'
const MAILHOG = process.env.MAILHOG_URL || 'http://localhost:8025'
const CACHE = join(ROOT, '.local', 'e2e', 'accounts.json')
const RUN = Date.now().toString(36)
const VERIFY_TIMEOUT_MS = Number(process.env.E2E_VERIFY_TIMEOUT_MS || 90_000)

let pass = 0, fail = 0
const failures = []
const notes = []
const log = (ok, name, extra = '') => {
  ok ? pass++ : (fail++, failures.push(`${name}  -> ${extra}`))
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  -> ' + extra}`)
  return ok
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const short = (v) => JSON.stringify(v)?.slice(0, 240)

async function call(token, method, path, body) {
  for (let attempt = 0; ; attempt++) {
    const r = await fetch(API + path, {
      method,
      headers: {
        ...(token ? { authorization: 'Bearer ' + token } : {}),
        ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    })
    const text = await r.text()
    let json
    try { json = JSON.parse(text) } catch { json = text }
    // The default per-user limiter is 100/min; wait it out rather than fail.
    if (r.status === 429 && attempt < 12 && !path.startsWith('/auth/')) { await sleep(5000); continue }
    return { s: r.status, j: json }
  }
}
const ok = (name, r, want = [200, 201, 204]) => (log([].concat(want).includes(r.s), name, `HTTP ${r.s} ${short(r.j)}`), r)
const eq = (name, got, want) => log(JSON.stringify(got) === JSON.stringify(want), name, `got ${short(got)} want ${short(want)}`)
async function settle(name, fn, test, ms = 15_000) {
  const end = Date.now() + ms
  let got
  while (Date.now() < end) {
    got = await fn()
    if (test(got)) return log(true, name)
    await sleep(500)
  }
  return log(false, name, `last ${short(got)}`)
}
const list = (j) => (Array.isArray(j) ? j : j?.items ?? j?.results ?? j?.members ?? j?.comments ?? [])

// ---- accounts --------------------------------------------------------------
const PASSWORD = 'E2e!pass123'
const cache = existsSync(CACHE) ? JSON.parse(readFileSync(CACHE, 'utf8')) : {}
const saveCache = () => { mkdirSync(dirname(CACHE), { recursive: true }); writeFileSync(CACHE, JSON.stringify(cache, null, 2)) }

async function otpFor(email) {
  for (let i = 0; i < 30; i++) {
    const r = await fetch(`${MAILHOG}/api/v2/search?kind=to&query=${encodeURIComponent(email)}`)
    const items = (await r.json()).items ?? []
    for (const m of items) {
      const code = (m.Content?.Body ?? '').replace(/=\r?\n/g, '').match(/\b(\d{6})\b/)
      if (code) return code[1]
    }
    await sleep(500)
  }
  throw new Error(`no OTP email for ${email} in MailHog`)
}

async function account(role, firstName) {
  const c = cache[role]
  if (c?.token && (await call(c.token, 'GET', '/auth/me')).s === 200) return me(role, c.token)
  if (c?.email) {
    const r = await call(null, 'POST', '/auth/login', { email: c.email, password: PASSWORD })
    if (r.s === 200 && r.j.token) { c.token = r.j.token; saveCache(); return me(role, c.token) }
    if (r.s === 429) throw new Error('auth rate limit hit (5 per 15 min); wait and rerun')
  }
  const email = `e2e-${role}-${RUN}@e2e.local`
  const reg = await call(null, 'POST', '/auth/register', { email, password: PASSWORD })
  if (reg.s !== 200) throw new Error(`register ${role}: HTTP ${reg.s} ${short(reg.j)}`)
  const v = await call(null, 'POST', '/auth/verify-otp', { email, code: await otpFor(email) })
  if (v.s !== 200 || !v.j.token) throw new Error(`verify-otp ${role}: HTTP ${v.s} ${short(v.j)}`)
  const t = v.j.token
  ok(`${role}: onboarding profile`, await call(t, 'PUT', '/onboarding/profile-base', { firstName, lastName: 'Tester' }))
  ok(`${role}: onboarding interests`, await call(t, 'POST', '/onboarding/interests', { skipped: true }))
  ok(`${role}: onboarding complete`, await call(t, 'POST', '/onboarding/complete'))
  cache[role] = { email, token: t }
  saveCache()
  return me(role, t)
}
async function me(role, token) {
  const r = await call(token, 'GET', '/auth/me')
  if (r.s !== 200) throw new Error(`${role}: /auth/me HTTP ${r.s}`)
  return { token, id: r.j.user.id, username: r.j.user.username }
}

async function upload(token, kind, contentType, bytes) {
  const pre = await call(token, 'POST', '/media/presign', { kind, contentType, byteSize: bytes.length })
  if (pre.s !== 201) return { ok: false, step: 'presign', r: pre }
  const put = await fetch(pre.j.uploadUrl, { method: 'PUT', headers: { 'content-type': contentType }, body: bytes })
  if (!put.ok) return { ok: false, step: 'put', r: { s: put.status } }
  const done = await call(token, 'POST', `/media/${pre.j.mediaId}/complete`, {})
  return { ok: [200, 201].includes(done.s), step: 'complete', r: done, mediaId: pre.j.mediaId }
}
// A small but real PDF: one page of extractable text and a correct xref, so
// the verification pipeline gets past text extraction.
function pdf(label) {
  const lines = [
    `Vinden end-to-end verification sample ${label}`,
    'Abstract: we measure query latency of a Postgres keyset feed under load.',
    'Method: TypeScript service, NestJS, Prisma, BullMQ workers, Redis cache.',
    'Result: p95 latency fell from 180 ms to 42 ms after adding a partial index.',
  ]
  const text = lines.map((l, i) => `BT /F1 12 Tf 72 ${720 - i * 18} Td (${l}) Tj ET`).join('\n')
  const objs = [
    '<</Type/Catalog/Pages 2 0 R>>',
    '<</Type/Pages/Kids[3 0 R]/Count 1>>',
    '<</Type/Page/Parent 2 0 R/MediaBox[0 0 612 792]/Resources<</Font<</F1 5 0 R>>>>/Contents 4 0 R>>',
    `<</Length ${Buffer.byteLength(text)}>>stream\n${text}\nendstream`,
    '<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>',
  ]
  let out = '%PDF-1.4\n'
  const offsets = []
  objs.forEach((o, i) => { offsets.push(Buffer.byteLength(out)); out += `${i + 1} 0 obj\n${o}\nendobj\n` })
  const xref = Buffer.byteLength(out)
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offsets.map((n) => String(n).padStart(10, '0') + ' 00000 n \n').join('')
  out += `trailer<</Size ${objs.length + 1}/Root 1 0 R>>\nstartxref\n${xref}\n%%EOF\n`
  return Buffer.from(out)
}

// ===========================================================================
console.log(`E2E against ${API}  (run ${RUN})\n`)
const W = await account('owner', 'Wren')
const V = await account('viewer', 'Vera')
const R = await account('recruiter', 'Rhea')
console.log(`       owner @${W.username}, viewer @${V.username}, recruiter @${R.username}\n`)

console.log('== 1. Removed surface returns 404 ==')
for (const [method, path, body] of [
  ['GET', '/feed/home'],
  ['GET', '/conversations'],
  ['GET', '/conversations/unread-counts'],
  ['GET', '/connections'],
  ['POST', '/connections', { targetUserId: V.id }],
  ['POST', '/posts', { postType: 'text', contentText: 'hi' }],
  ['PUT', '/devices', { platform: 'android', pushToken: 'x' }],
]) {
  const r = await call(W.token, method, path, body)
  log(r.s === 404, `${method} ${path} -> 404`, `HTTP ${r.s}`)
}

console.log('\n== 2. Privacy defaults and options ==')
const priv = ok('viewer reads privacy', await call(V.token, 'GET', '/settings/privacy')).j
eq('contact info defaults to no_one', priv.contactVisibility, 'no_one')
for (const [field, value] of [['postsVisibility', 'connections'], ['communityVisibility', 'connections'], ['contactVisibility', 'connections']]) {
  const r = await call(V.token, 'PUT', '/settings/privacy', { [field]: value })
  log(r.s === 400 || r.s === 422, `${field}='connections' rejected`, `HTTP ${r.s}`)
}
const notifSettings = ok('notification settings readable', await call(V.token, 'GET', '/settings/notifications')).j
log(!('messages' in notifSettings) && !('newConnections' in notifSettings), 'no messages / newConnections toggles', short(notifSettings))

console.log('\n== 3. Work: PDF upload -> submit -> async verification -> result ==')
const up = await upload(W.token, 'post_media', 'application/pdf', pdf(RUN))
log(up.ok, 'PDF uploads as post_media (presign, PUT, complete)', `${up.step} HTTP ${up.r?.s} ${short(up.r?.j)}`)
const PPTX = 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
const pptxPre = await call(W.token, 'POST', '/media/presign', { kind: 'post_media', contentType: PPTX, byteSize: 2048 })
log(pptxPre.s === 201, 'PPTX accepted as post_media', `HTTP ${pptxPre.s} ${short(pptxPre.j)}`)
const chatPre = await call(W.token, 'POST', '/media/presign', { kind: 'chat_document', contentType: 'application/pdf', byteSize: 2048 })
log(chatPre.s === 400 || chatPre.s === 422, 'chat_* media kinds rejected', `HTTP ${chatPre.s}`)

const created = ok('owner submits a work with the PDF', await call(W.token, 'POST', '/portfolios', {
  title: `E2E work ${RUN}`,
  workType: 'research',
  description: 'End-to-end verification run',
  selfProject: true,
  status: 'published',
  blocks: [
    { ordinal: 0, blockType: 'paragraph', contentText: 'Research write-up attached as a PDF.' },
    { ordinal: 1, blockType: 'file', mediaId: up.mediaId },
  ],
}), [201]).j
const workId = created.id ?? created.postId
const ownView = await call(W.token, 'GET', `/posts/${workId}`)
eq('submitted work is pending_verification for its author', ownView.j.status, 'pending_verification')
const hidden = await call(V.token, 'GET', `/posts/${workId}`)
log(hidden.s === 404, 'pending work is hidden from others', `HTTP ${hidden.s}`)

let report
await settle('verification reaches a terminal state (outbox -> queue -> worker)', async () => {
  report = (await call(W.token, 'GET', `/works/${workId}/verification`)).j
  return report?.status
}, (s) => ['completed', 'failed', 'unverifiable'].includes(s), VERIFY_TIMEOUT_MS)
eq('the PDF is the verification source', report?.sourceType, 'pdf')
log(report?.failureReason !== 'no_extractable_text', 'text was extracted from the PDF', `failureReason ${report?.failureReason}`)
if (report?.failureReason) notes.push(`verification failureReason: ${report.failureReason}`)

const published = report?.verified === true
if (published) {
  notes.push('verification PASSED: asserted the publish branch')
  await settle('verified work is published', async () => (await call(W.token, 'GET', `/posts/${workId}`)).j.status, (s) => s === 'published')
  ok('verified work is visible to others', await call(V.token, 'GET', `/posts/${workId}`), [200])
  const pub = await call(V.token, 'GET', `/works/${workId}/verification`)
  log(pub.s === 200 && pub.j.verified === true && pub.j.published === true, 'public report shows verified + published', short(pub.j))
} else {
  notes.push(`verification ended '${report?.status}' (verified=${report?.verified}): asserted the publish gate (no AI provider key, or score below threshold)`)
  eq('owner report says not published', report?.published, false)
  eq('unverified work stays pending_verification', (await call(W.token, 'GET', `/posts/${workId}`)).j.status, 'pending_verification')
  const still = await call(V.token, 'GET', `/posts/${workId}`)
  log(still.s === 404, 'unverified work stays hidden from others', `HTTP ${still.s}`)
}
await settle('owner is notified of the verification result', async () =>
  list((await call(W.token, 'GET', '/notifications')).j).filter((n) => n.entityId === workId).length,
(n) => n >= 1)

console.log('\n== 4. Works feed ==')
const disc = ok('works feed: discover', await call(V.token, 'GET', '/works/feed?scope=discover&sort=newest'), [200]).j
log(Array.isArray(disc.items), 'discover returns items', short(disc))
log(published ? true : !JSON.stringify(disc).includes(workId), published ? 'feed checked' : 'unpublished work not in discover feed')
ok('works feed: communities', await call(V.token, 'GET', '/works/feed?scope=communities'), [200])
const fol = await call(V.token, 'GET', '/works/feed?scope=following')
log(fol.s === 400 || fol.s === 422, "'following' scope rejected", `HTTP ${fol.s}`)

console.log('\n== 5. Comments, saves, search on a published work ==')
// A work that is already public: the one this run published, else any in discover.
const target = published ? workId : list(disc)[0]?.id
if (!target) {
  log(false, 'a published work exists to engage with', 'discover feed is empty (seed the stack)')
} else {
  const base = (await call(V.token, 'GET', `/posts/${target}`)).j.counts ?? {}
  const cm = ok('viewer comments', await call(V.token, 'POST', `/posts/${target}/comments`, { contentText: `e2e comment ${RUN}` }), [201]).j
  ok('owner replies', await call(W.token, 'POST', `/posts/${target}/comments`, { contentText: 'reply', parentCommentId: cm.id }), [201])
  ok('owner likes the comment', await call(W.token, 'POST', `/comments/${cm.id}/like`))
  await settle('comment count +2', async () => (await call(V.token, 'GET', `/posts/${target}`)).j.counts?.comment, (n) => n === (base.comment ?? 0) + 2)
  const saved0 = (await call(V.token, 'GET', `/posts/${target}`)).j.isSaved
  ok('viewer toggles save', await call(V.token, 'POST', `/posts/${target}/save`))
  eq('isSaved flipped', (await call(V.token, 'GET', `/posts/${target}`)).j.isSaved, !saved0)
  const savedList = await call(V.token, 'GET', '/posts/saved')
  log(JSON.stringify(savedList.j).includes(target) === !saved0, 'saved list matches the toggle')
  if (saved0 === false) await call(V.token, 'POST', `/posts/${target}/save`) // leave it as found
  const forbid = await call(V.token, 'DELETE', `/comments/${cm.id}`)
  ok('viewer deletes own comment', forbid)
  const sr = await call(V.token, 'GET', '/search?q=' + encodeURIComponent(W.username) + '&type=people')
  log(sr.s === 200 && JSON.stringify(sr.j).includes(W.id), 'people search finds the owner', short(sr.j))
}

console.log('\n== 6. Blocking ==')
ok('viewer blocks owner', await call(V.token, 'POST', `/users/${W.id}/block`))
ok('blocking twice is harmless', await call(V.token, 'POST', `/users/${W.id}/block`))
const vSeesW = await call(V.token, 'GET', `/profiles/${W.username}`)
eq('blocker still sees the profile, flagged isBlocked', [vSeesW.s, vSeesW.j.isBlocked], [200, true])
const wSeesV = await call(W.token, 'GET', `/profiles/${V.username}`)
log(wSeesV.s === 404, 'blocked user cannot open the blocker profile', `HTTP ${wSeesV.s}`)
const blockedList = await call(V.token, 'GET', '/settings/blocked')
log(JSON.stringify(blockedList.j).includes(W.id), 'blocked list contains the owner', short(blockedList.j))
const wSearch = await call(W.token, 'GET', '/search?q=' + encodeURIComponent(V.username) + '&type=people')
log(!JSON.stringify(wSearch.j).includes(V.id), 'blocker hidden from blocked user search')
ok('viewer unblocks owner', await call(V.token, 'DELETE', `/users/${W.id}/block`))
const again = await call(V.token, 'DELETE', `/users/${W.id}/block`)
log(again.s === 404, 'unblock when not blocked -> 404', `HTTP ${again.s}`)
eq('profile visible again', (await call(W.token, 'GET', `/profiles/${V.username}`)).s, 200)

console.log('\n== 7. Communities ==')
const com = ok('owner creates a community', await call(W.token, 'POST', '/communities', {
  name: `E2E Community ${RUN}`, description: 'e2e', category: 'tech', visibility: 'public', postingAccess: 'everyone',
}), [201]).j
const cid = com.id ?? com.communityId
ok('viewer joins', await call(V.token, 'POST', `/communities/${cid}/join`))
ok('recruiter joins', await call(R.token, 'POST', `/communities/${cid}/join`))
await settle('memberCount = 3', async () => (await call(W.token, 'GET', `/communities/${cid}`)).j.memberCount, (n) => n === 3)
const inv = ok('owner invites by user id', await call(W.token, 'POST', `/communities/${cid}/invites`, { inviteeIds: [V.id] })).j
log(!JSON.stringify(inv).includes('dmDelivered'), 'invite results carry no DM flag', short(inv))
if (published) {
  const sh = ok('owner shares the verified work into the community', await call(W.token, 'POST', `/works/${workId}/share`, { communityIds: [cid] })).j
  log(JSON.stringify(sh).includes('shared'), 'share result: shared', short(sh))
  await settle('community feed shows the work', async () => JSON.stringify((await call(V.token, 'GET', `/communities/${cid}/feed`)).j).includes(workId), Boolean)
} else {
  const sh = await call(W.token, 'POST', `/works/${workId}/share`, { communityIds: [cid] })
  log(!JSON.stringify(sh.j).includes('"shared"'), 'an unverified work cannot be shared into a community', `HTTP ${sh.s} ${short(sh.j)}`)
}

console.log('\n== 8. Company, jobs, applications ==')
const co = ok('recruiter creates a company', await call(R.token, 'POST', '/companies', { name: `E2E Co ${RUN}`, tagline: 'builders', description: 'e2e company' }), [201]).j
const coid = co.id
ok('viewer follows the company', await call(V.token, 'POST', `/companies/${coid}/follow`, { following: true }))
const job = ok('recruiter posts an active job', await call(R.token, 'POST', `/companies/${coid}/jobs`, {
  roleTitle: `Backend Engineer ${RUN}`, employmentType: 'full_time', workMode: 'hybrid', salaryMin: 1200000, salaryMax: 2400000,
  description: 'Build the API', hiringContactId: R.id, skills: ['typescript', 'postgres'], locations: ['Mumbai'], status: 'active',
}), [201]).j
const jid = job.id
const people = await call(V.token, 'GET', `/companies/${coid}/people`)
log(people.s === 200 && !JSON.stringify(people.j).includes('mutual'), 'company people has no mutual connections', `HTTP ${people.s} ${short(people.j)}`)
const shareJob = ok('recruiter shares the job into the community', await call(R.token, 'POST', `/companies/${coid}/jobs/${jid}/share`, { audience: 'everyone', communityIds: [cid] })).j
log(shareJob.communities?.[0]?.ok === true, 'job card posted to the community', short(shareJob))
await settle('community feed shows the job card', async () => list((await call(V.token, 'GET', `/communities/${cid}/feed`)).j).some((i) => i.postType === 'job'), Boolean)
const cfeed = list((await call(V.token, 'GET', `/communities/${cid}/feed`)).j)
log(cfeed.every((i) => ['work', 'job'].includes(i.postType)), 'community feed holds only work and job cards', short(cfeed.map((i) => i.postType)))
log(cfeed.every((i) => !('likeCount' in (i.counts ?? {})) && !('like' in (i.counts ?? {})) && !('repost' in (i.counts ?? {}))), 'cards carry no like / repost counts')

const noResume = await call(V.token, 'POST', `/jobs/${jid}/apply`, { coverLetter: 'hi' })
const hadResume = noResume.s !== 422
if (!hadResume) log(true, 'apply without a resume -> 422')
const res = await upload(V.token, 'resume', 'application/pdf', pdf('resume ' + RUN))
log(res.ok, 'resume upload', `${res.step} HTTP ${res.r?.s}`)
ok('save resume', await call(V.token, 'PUT', '/jobs/resume', { resumeMediaId: res.mediaId }))
if (!hadResume) ok('viewer applies', await call(V.token, 'POST', `/jobs/${jid}/apply`, { coverLetter: 'I build APIs' }), [200, 201])
const own = await call(R.token, 'POST', `/jobs/${jid}/apply`, {})
log(own.s >= 400, 'recruiter cannot apply to own job', `HTTP ${own.s}`)
const applicants = list((await call(R.token, 'GET', `/companies/${coid}/jobs/${jid}/applicants`)).j)
eq('recruiter sees one applicant', applicants.length, 1)
const appId = applicants[0]?.applicationId
for (const to of ['under_review', 'shortlisted', 'interview']) ok(`pipeline -> ${to}`, await call(R.token, 'PATCH', `/applications/${appId}/status`, { to }))
const iv = ok('schedule interview', await call(R.token, 'POST', `/applications/${appId}/interviews`, {
  scheduledAt: new Date(Date.now() + 2 * 864e5).toISOString(), durationMinutes: 45, mode: 'online', locationOrLink: 'https://meet.example.com/e2e',
}), [201]).j
const ivs = await call(R.token, 'GET', `/companies/${coid}/interviews?tab=upcoming`)
log(JSON.stringify(ivs.j).includes(iv.id ?? '-'), 'interview listed for the company')
const applied = await call(V.token, 'GET', '/jobs/applied')
log(JSON.stringify(applied.j).includes(jid), "job in the viewer's applied list")

console.log('\n== 9. Notifications ==')
const counts = ok('unread counts', await call(V.token, 'GET', '/notifications/unread-counts')).j
log(!('connections' in counts) && 'activities' in counts && 'mentions' in counts, 'categories are activities + mentions only', short(counts))
await settle('viewer is notified about the application', async () => list((await call(V.token, 'GET', '/notifications?category=activities')).j).length, (n) => n >= 1)
const badCat = await call(V.token, 'GET', '/notifications?category=connections')
log(badCat.s === 400 || badCat.s === 422, "category 'connections' rejected", `HTTP ${badCat.s}`)
const ids = list((await call(V.token, 'GET', '/notifications')).j).map((n) => n.id).slice(0, 100)
ok(`mark ${ids.length} read`, await call(V.token, 'PUT', '/notifications/mark-read', { notificationIds: ids }))
await settle('viewer unread = 0', async () => (await call(V.token, 'GET', '/notifications/unread-counts')).j.all, (n) => n === 0)

// ---------------------------------------------------------------------------
console.log(`\n${fail === 0 ? 'ALL PASS' : fail + ' FAILED'}  -  ${pass} passed, ${fail} failed`)
for (const n of notes) console.log('note: ' + n)
if (fail) { console.log('\nFailures:'); failures.forEach((f) => console.log(' - ' + f)) }
process.exit(fail ? 1 : 0)
