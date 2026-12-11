/**
 * Dev-only demo data for the candidate flow on the LOCAL Docker stack.
 *
 * Creates (or reuses) two accounts through the real API, email + OTP via
 * MailHog:
 *   - candidate: a published work backed by a one-time GitHub submission
 *     (octocat/Hello-World at a fixed commit) with a completed verification
 *     report, plus a resume so it can apply to jobs;
 *   - recruiter: a company with one active job.
 *
 * Verified GitHub submissions normally need a configured GitHub App, so the
 * submission and its verification report are written straight into the local
 * Postgres container (docker exec psql). That is why this script refuses to run
 * against anything but the local stack.
 *
 *   node scripts/stack/seed-demo.mjs               (STACK_URL default http://localhost:8080)
 *   node scripts/stack/seed-demo.mjs --extra-work  also a second submitted work
 *                                                  (another commit), e.g. to try
 *                                                  a second interview
 *
 * Credentials are cached in the git-ignored .local/demo/accounts.json and
 * printed (local throwaway accounts only).
 */
import { execFileSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const STACK = process.env.STACK_URL || 'http://localhost:8080'
const API = STACK + '/api/v1'
const MAILHOG = process.env.MAILHOG_URL || 'http://localhost:8025'
const PG_CONTAINER = process.env.PG_CONTAINER || 'docker-postgres-1'
const CACHE = join(ROOT, '.local', 'demo', 'accounts.json')

const REPO = {
  id: '1296269',
  fullName: 'octocat/Hello-World',
  url: 'https://github.com/octocat/Hello-World',
  branch: 'master',
  sha: '7fd1a60b01f91b314f59955a4e4d4e80d8edf11d',
  firstSha: '553c2077f0edc3d5dc5d17262f6aa498e69d6f8e',
}

const host = new URL(STACK).hostname
if (!['localhost', '127.0.0.1'].includes(host)) {
  console.error(`refusing: ${STACK} is not the local stack`)
  process.exit(1)
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
async function call(token, method, path, body) {
  const r = await fetch(API + path, {
    method,
    headers: {
      ...(token ? { authorization: 'Bearer ' + token } : {}),
      ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  })
  const text = await r.text()
  let j
  try { j = JSON.parse(text) } catch { j = text }
  return { s: r.status, j }
}
function must(r, what, want = [200, 201, 204]) {
  if (!want.includes(r.s)) throw new Error(`${what}: HTTP ${r.s} ${JSON.stringify(r.j).slice(0, 200)}`)
  return r.j
}
function sql(statement) {
  return execFileSync('docker', ['exec', '-i', PG_CONTAINER, 'psql', '-U', 'hatch', '-d', 'hatch', '-v', 'ON_ERROR_STOP=1', '-tA'], {
    input: statement,
    encoding: 'utf8',
  }).trim()
}
const lit = (v) => `'${String(v).replace(/'/g, "''")}'`

const cache = existsSync(CACHE) ? JSON.parse(readFileSync(CACHE, 'utf8')) : {}
const save = () => { mkdirSync(dirname(CACHE), { recursive: true }); writeFileSync(CACHE, JSON.stringify(cache, null, 2)) }

async function otpFor(email) {
  for (let i = 0; i < 40; i++) {
    const r = await fetch(`${MAILHOG}/api/v2/search?kind=to&query=${encodeURIComponent(email)}`)
    for (const m of (await r.json()).items ?? []) {
      const code = (m.Content?.Body ?? '').replace(/=\r?\n/g, '').match(/\b(\d{6})\b/)
      if (code) return code[1]
    }
    await sleep(500)
  }
  throw new Error(`no OTP email for ${email}`)
}

async function account(role, firstName, lastName) {
  const c = cache[role]
  if (c?.token && (await call(c.token, 'GET', '/auth/me')).s === 200) return c
  if (c?.email && c.password) {
    const r = await call(null, 'POST', '/auth/login', { email: c.email, password: c.password })
    if (r.s === 200 && r.j.token) { c.token = r.j.token; save(); return c }
    if (r.s === 429) throw new Error('auth rate limit (5 per 15 min); wait and rerun')
  }
  const email = `demo-${role}-${Date.now().toString(36)}@demo.local`
  const password = `Demo-${randomBytes(9).toString('base64url')}!7a`
  must(await call(null, 'POST', '/auth/register', { email, password }), `register ${role}`, [200])
  const v = must(await call(null, 'POST', '/auth/verify-otp', { email, code: await otpFor(email) }), `verify ${role}`, [200])
  const t = v.token
  must(await call(t, 'PUT', '/onboarding/profile-base', { firstName, lastName }), `${role} profile`)
  must(await call(t, 'POST', '/onboarding/interests', { skipped: true }), `${role} interests`)
  must(await call(t, 'POST', '/onboarding/complete'), `${role} onboarding`)
  const me = must(await call(t, 'GET', '/auth/me'), `${role} me`)
  cache[role] = { email, password, token: t, userId: me.user.id }
  save()
  return cache[role]
}

// A one-page PDF for the resume upload (resumes still accept PDF).
function resumePdf(name) {
  // The parser needs at least 200 characters of text (MIN_TEXT_CHARS in the AI service).
  const lines = [
    `${name} - Backend Engineer`,
    'Skills: TypeScript, Node.js, PostgreSQL, Redis, Docker, React, REST APIs',
    'Experience: 3 years building backend services and data pipelines',
    'Built a job matching service with Node.js and PostgreSQL full text search',
    'Education: B.Tech Computer Science',
  ]
  const text = 'BT /F1 11 Tf 60 740 Td 14 TL ' + lines.map((l) => `(${l}) Tj T*`).join(' ') + ' ET'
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

async function uploadResume(token, name) {
  const bytes = resumePdf(name)
  const pre = must(await call(token, 'POST', '/media/presign', { kind: 'resume', contentType: 'application/pdf', byteSize: bytes.length }), 'resume presign', [201])
  const put = await fetch(pre.uploadUrl, { method: 'PUT', headers: { 'content-type': 'application/pdf' }, body: bytes })
  if (!put.ok) throw new Error(`resume PUT ${put.status} (is S3_PUBLIC_HOST the current LAN IP?)`)
  must(await call(token, 'POST', `/media/${pre.mediaId}/complete`, {}), 'resume complete')
  must(await call(token, 'PUT', '/jobs/resume', { resumeMediaId: pre.mediaId }), 'resume save')
}

// ---------------------------------------------------------------------------
const C = await account('candidate', 'Asha', 'Demo')
const R = await account('recruiter', 'Ravi', 'Demo')

async function seedWork(key, sha, title) {
  if (cache[key]) return
  const w = must(await call(C.token, 'POST', '/portfolios', {
    title,
    shortDescription: 'Demo project submitted from GitHub',
    workType: 'code',
    selfProject: true,
    status: 'draft',
    skills: ['git', 'markdown'],
    blocks: [{ ordinal: 0, blockType: 'paragraph', contentText: 'A small demo repository used to exercise the candidate flow.' }],
  }), 'create work', [201])
  const workId = w.id ?? w.postId
  const stepOutputs = {
    source: {
      exists: true, is_fork: false, archived: false, default_branch: REPO.branch, commit_sha: sha,
      readme_present: true, manifests: [], languages: {}, commit_count_sampled: 3, clone_ok: true,
      commit_log: [{ date: '2012-03-06T15:06:50-08:00', message: 'Merge pull request #6 from Spaceghost/patch-1' }],
    },
    detected_technologies: ['git', 'markdown'],
    classification: { category: 'code', confidence: 0.8 },
    complexity: { level: 'basic', reasons: ['Single README file', 'Three commits'] },
    skill_scores: [{ skill: 'git', score: 70 }, { skill: 'markdown', score: 65 }],
    ownership: { score: 0.5, matched: ['email_match'], unmatched: [] },
    models: { fast: 'seed', analysis: 'seed' },
  }
  sql(`BEGIN;
UPDATE posts SET status = 'published' WHERE id = ${lit(workId)};
UPDATE portfolios SET github_url = ${lit(REPO.url)} WHERE post_id = ${lit(workId)};
INSERT INTO work_submissions (post_id, user_id, github_repo_id, repo_full_name, repo_url, branch, commit_sha)
  VALUES (${lit(workId)}, ${lit(C.userId)}, ${lit(REPO.id)}, ${lit(REPO.fullName)}, ${lit(REPO.url)}, ${lit(REPO.branch)}, ${lit(sha)});
INSERT INTO work_verifications (post_id, status, source_type, source_ref, confidence, work_score, score_components,
  strong_signals, weak_signals, concerns, detected_skills, skill_scores, step_outputs, completed_at)
  VALUES (${lit(workId)}, 'completed', 'github', ${lit(REPO.url)}, 72, 58,
  '{"ownership":0.5,"activity":0.4,"completeness":0.5,"complexity":0.3}'::jsonb,
  '[{"code":"email_match","message":"Commit author email matches your account"}]'::jsonb,
  '[{"code":"few_commits","message":"Only a few commits"}]'::jsonb, '[]'::jsonb,
  ARRAY['git','markdown'], '[{"skill":"git","score":70},{"skill":"markdown","score":65}]'::jsonb,
  ${lit(JSON.stringify(stepOutputs))}::jsonb, now())
ON CONFLICT (post_id) DO NOTHING;
COMMIT;`)
  cache[key] = workId
  save()
}


await seedWork('workId', REPO.sha, 'Hello World service')
if (process.argv.includes('--extra-work')) await seedWork('extraWorkId', REPO.firstSha, 'Hello World, first commit')

if (!cache.resume) { await uploadResume(C.token, 'Asha Demo'); cache.resume = true; save() }

if (!cache.companyId) {
  const co = must(await call(R.token, 'POST', '/companies', { name: `Demo Co ${Date.now().toString(36)}`, tagline: 'builders', description: 'demo company' }), 'company', [201])
  cache.companyId = co.id
  save()
}
if (!cache.jobId) {
  const job = must(await call(R.token, 'POST', `/companies/${cache.companyId}/jobs`, {
    roleTitle: 'Backend Engineer', employmentType: 'full_time', workMode: 'hybrid', salaryMin: 1200000, salaryMax: 2400000,
    description: 'Build the API', hiringContactId: R.userId, skills: ['typescript', 'postgres'], locations: ['Mumbai'], status: 'active',
  }), 'job', [201])
  cache.jobId = job.id
  save()
}

console.log(`demo ready on ${STACK}
  candidate  ${C.email}  /  ${C.password}
  recruiter  ${R.email}  /  ${R.password}
  work       ${STACK}/work/${cache.workId}   (GitHub ${REPO.fullName} @ ${REPO.sha.slice(0, 7)}, verified)
  job        ${cache.jobId} at company ${cache.companyId}${cache.extraWorkId ? `
  2nd work   ${STACK}/work/${cache.extraWorkId}` : ''}`)
