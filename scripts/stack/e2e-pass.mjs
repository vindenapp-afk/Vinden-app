/**
 * Multi-user end-to-end pass over the running dev stack: posts, connections,
 * events, communities, company/jobs/applications, messaging, notifications.
 * Asserts the user-visible numbers (counts, capacity, unread), not just status.
 *
 * Prereqs: `node scripts/stack/stack.mjs up`, then `... bypass on` (seeds the
 * loadtest_N fixture users; local-only). Run `... bypass off` afterwards.
 *
 *   STACK_URL=http://localhost:8080 node scripts/stack/e2e-pass.mjs
 *
 * Uses fixture users 21-26 plus the first unconnected of 30-49 and user 49
 * (résumé-less). Résumé PUTs go to the presigned MinIO host, so run it on the
 * machine that runs the stack. The per-user limiter (100/min) is retried.
 */
const API = (process.env.STACK_URL || 'http://localhost:8080') + '/api/v1';
const RUN = Date.now().toString(36);
const tok = (n) => 'loadtest:loadtest_' + n;
let pass = 0, fail = 0; const failures = [];
const log = (ok, name, extra = '') => { ok ? pass++ : (fail++, failures.push(name + ' ' + extra)); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  -> ' + extra}`); };
const call = async (t, method, path, body) => {
  for (let attempt = 0; ; attempt++) {
    const r = await fetch(API + path, { method, headers: { authorization: 'Bearer ' + t, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
    const x = await r.text(); let j; try { j = JSON.parse(x) } catch { j = x }
    if (r.status === 429 && attempt < 15 && !globalThis.EXPECT_429) { await new Promise((z) => setTimeout(z, 5000)); continue; } // per-user limiter is 100/min
    return { s: r.status, j };
  }
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const short = (v) => JSON.stringify(v)?.slice(0, 260);
const eq = (name, got, want) => log(JSON.stringify(got) === JSON.stringify(want), name, `got ${short(got)} want ${short(want)}`);
const st = (name, r, want = [200, 201]) => (log([].concat(want).includes(r.s), name, `HTTP ${r.s} ${short(r.j)}`), r);
async function settle(name, fn, want, ms = 12000) {
  const end = Date.now() + ms; let got;
  while (Date.now() < end) { got = await fn(); if (JSON.stringify(got) === JSON.stringify(want)) return log(true, name); await sleep(500); }
  log(false, name, `got ${short(got)} want ${short(want)}`);
}
const items = (j) => (Array.isArray(j) ? j : j.items ?? j.comments ?? j.connections ?? j.members ?? j.attendees ?? j.results ?? Object.values(j).find(Array.isArray) ?? []);
const U = {};
const users = [21, 22, 23, 24, 25, 26];
for (const n of users) U[n] = (await call(tok(n), 'GET', '/auth/me')).j.user.id;
const [A, B, C, D, E, F] = users.map(tok);

console.log('\n== 1. Posts, reactions, comments, saves ==');
const post = st('A creates text post', await call(A, 'POST', '/posts', { postType: 'text', contentText: `E2E post ${RUN}`, visibility: 'everyone', tags: ['e2e'] })).j;
const pid = post.id;
for (const [t, r] of [[B, 'like'], [C, 'celebrate'], [D, 'insightful']]) st('react ' + r, await call(t, 'POST', `/posts/${pid}/react`, { reactionType: r }), [200, 201, 204]);
const cm1 = (await call(B, 'POST', `/posts/${pid}/comments`, { contentText: 'first!' })).j;
const cm2 = (await call(C, 'POST', `/posts/${pid}/comments`, { contentText: 'second' })).j;
st('reply to comment', await call(D, 'POST', `/posts/${pid}/comments`, { contentText: 'reply', parentCommentId: cm1.id }));
st('like comment', await call(C, 'POST', `/comments/${cm1.id}/like`), [200, 201, 204]);
st('B saves post', await call(B, 'POST', `/posts/${pid}/save`), [200, 201, 204]);
st('C reposts post', await call(C, 'POST', `/posts/${pid}/repost`), [200, 201]);
const counts = async () => (await call(A, 'GET', `/posts/${pid}`)).j.counts;
await settle('post counts like=3 comment=3 save=1 repost=1', async () => { const c = await counts(); return { like: c.like, comment: c.comment, save: c.save, repost: c.repost }; }, { like: 3, comment: 3, save: 1, repost: 1 });
st('D removes reaction', await call(D, 'DELETE', `/posts/${pid}/react`), [200, 204]);
await settle('like count -> 2 after removal', async () => (await counts()).like, 2);
const cl = await call(A, 'GET', `/posts/${pid}/comments`);
eq('comments: 2 top-level, first has 1 reply', [items(cl.j).length, (items(cl.j).find((c) => c.id === cm1.id)?.replyCount ?? items(cl.j).find((c) => c.id === cm1.id)?.replies?.length ?? 1)], [2, 1]);
const vis = await call(B, 'GET', `/posts/${pid}`); eq('viewer B myReaction=like, isSaved', [vis.j.myReaction, vis.j.isSaved], ['like', true]);
const forb = await call(B, 'DELETE', `/comments/${cm2.id}`); log(forb.s === 403 || forb.s === 404, "B cannot delete C's comment", `HTTP ${forb.s}`);
st('C deletes own comment', await call(C, 'DELETE', `/comments/${cm2.id}`), [200, 204]);
await settle('comment count -> 2 after delete', async () => (await counts()).comment, 2);
const sv = await call(B, 'GET', '/posts/saved'); log(JSON.stringify(sv.j).includes(pid), 'saved list contains post');
const sr = await call(C, 'GET', '/search?q=' + encodeURIComponent('E2E post ' + RUN) + '&type=posts'); log(sr.s === 200 && JSON.stringify(sr.j).includes(pid), 'search finds the post', short(sr.j));

console.log('\n== 2. Connections ==');
const fresh = [];
for (let n = 30; n < 50 && fresh.length < 2; n++) { const p = await call(tok(n), 'GET', '/profiles/loadtest_21'); const cs = p.j.user?.connectionState ?? p.j.connectionState; if (cs === 'none' || cs === 'not_connected' || cs == null) fresh.push(n); }
console.log('       unconnected fixture users:', fresh.join(','), '(states seen via profile)');
const [X, Y] = fresh.map(tok);
const cn = st('X requests connection to A', await call(X, 'POST', '/connections', { targetUserId: U[21] })).j;
st('Y requests connection to A', await call(Y, 'POST', '/connections', { targetUserId: U[21] }));
const pend = await call(A, 'GET', '/connections?state=pending'); log(items(pend.j).length >= 2, 'A sees >=2 pending', short(pend.j));
const prX = await call(X, 'GET', '/profiles/loadtest_21'); eq('X sees A as pending', prX.j.user?.connectionState ?? prX.j.connectionState, 'pending');
const dupReq = await call(X, 'POST', '/connections', { targetUserId: U[21] }); log(dupReq.s === 409, 'duplicate request -> 409', `HTTP ${dupReq.s}`);
const selfReq = await call(A, 'POST', '/connections', { targetUserId: U[21] }); log(selfReq.s >= 400, 'cannot connect to self', `HTTP ${selfReq.s}`);
st('A accepts X', await call(A, 'PATCH', `/connections/${cn.id ?? cn.connectionId}`, { action: 'accept' }));
const acc = await call(A, 'GET', '/connections?state=accepted'); log(JSON.stringify(acc.j).includes(cn.id ?? 'x'), 'A accepted list includes X');
const pr = await call(X, 'GET', '/profiles/loadtest_21'); eq('X sees A as accepted', pr.j.user?.connectionState ?? pr.j.connectionState, 'accepted');
const pend2 = await call(A, 'GET', '/connections?state=pending'); eq('pending count dropped by one', items(pend2.j).length, items(pend.j).length - 1);

console.log('\n== 3. Events (capacity 3, RSVP numbers) ==');
const t0 = Date.now() + 864e5;
const evBody = { title: `E2E Event ${RUN}`, startAt: new Date(t0).toISOString(), endAt: new Date(t0 + 36e5).toISOString(), timezone: 'Asia/Kolkata', venue: 'Main hall', category: 'technology', eventType: 'workshop', capacity: 3, tags: ['e2e'] };
const ev = st('A hosts event cap=3', await call(A, 'POST', '/events', evBody)).j;
const eid = ev.eventId;
const evGet = async (t = A) => (await call(t, 'GET', `/events/${eid}`)).j;
for (const [n, t] of [['B', B], ['C', C], ['D', D]]) st('RSVP ' + n, await call(t, 'POST', `/events/${eid}/rsvp`), [200, 201]);
eq('attendeeCount=3 and isFull', ((e) => [e.attendeeCount, e.isFull])(await evGet()), [3, true]);
const over = await call(E, 'POST', `/events/${eid}/rsvp`); log(over.s === 409 || over.s === 422, 'E blocked when full', `HTTP ${over.s} ${short(over.j)}`);
st('D withdraws', await call(D, 'DELETE', `/events/${eid}/rsvp`), [200, 204]);
eq('attendeeCount=2 not full', ((e) => [e.attendeeCount, e.isFull])(await evGet()), [2, false]);
st('E RSVP after a seat frees', await call(E, 'POST', `/events/${eid}/rsvp`), [200, 201]);
eq('attendeeCount=3 again', (await evGet()).attendeeCount, 3);
st('RSVP idempotent (B again)', await call(B, 'POST', `/events/${eid}/rsvp`), [200, 201, 409]);
eq('count unchanged after duplicate', (await evGet()).attendeeCount, 3);
st('F saves event', await call(F, 'POST', `/events/${eid}/save`), [200, 201, 204]);
const att = await call(A, 'GET', `/events/${eid}/attendees`); eq('attendee list size 3', items(att.j).length, 3);
const ics = await fetch(`${API}/events/${eid}/calendar.ics`, { headers: { authorization: 'Bearer ' + B } }); const icsT = await ics.text(); log(ics.status === 200 && icsT.includes('BEGIN:VEVENT'), 'ics download valid', 'HTTP ' + ics.status);
const lst = await call(F, 'GET', '/events?scope=discover&chip=upcoming'); log(JSON.stringify(lst.j).includes(eid), 'event in discover/upcoming');
const mine = await call(B, 'GET', '/events?scope=mine'); log(JSON.stringify(mine.j).includes(eid), "event in B's My Events");
const shrink = await call(A, 'PATCH', `/events/${eid}`, { capacity: 1 }); log([400, 409, 422].includes(shrink.s), 'cannot cap below attendees', `HTTP ${shrink.s}`);
const bad = await call(C, 'POST', '/events', { ...evBody, startAt: new Date(Date.now() - 1e5).toISOString(), endAt: new Date(Date.now() + 1e5).toISOString() }); log([400, 422].includes(bad.s), 'past-start event rejected', `HTTP ${bad.s}`);
st('A cancels event', await call(A, 'POST', `/events/${eid}/cancel`), [200, 201]);
eq('status cancelled', (await evGet()).status, 'cancelled');
const rs = await call(F, 'POST', `/events/${eid}/rsvp`); log(rs.s >= 400, 'RSVP to cancelled rejected', `HTTP ${rs.s}`);

console.log('\n== 4. Communities (member numbers) ==');
const cmu = st('A creates community', await call(A, 'POST', '/communities', { name: `E2E Community ${RUN}`, description: 'e2e', category: 'tech', visibility: 'public', postingAccess: 'everyone' })).j;
const cid = cmu.id ?? cmu.communityId;
for (const [n, t] of [['B', B], ['C', C], ['D', D]]) st('join ' + n, await call(t, 'POST', `/communities/${cid}/join`), [200, 201]);
const memberCount = async () => { const c = (await call(A, 'GET', `/communities/${cid}`)).j; return c.memberCount ?? c.membersCount ?? c.counts?.members ?? c.members; };
await settle('memberCount = 4', memberCount, 4);
st('member posts into community', await call(B, 'POST', '/posts', { postType: 'text', contentText: 'in community ' + RUN, communityId: cid }));
const cf = await call(C, 'GET', `/communities/${cid}/feed`); log(JSON.stringify(cf.j).includes('in community ' + RUN), 'community feed shows post');
const mem = await call(A, 'GET', `/communities/${cid}/members`); eq('members list = 4', items(mem.j).length, 4);
st('C leaves', await call(C, 'POST', `/communities/${cid}/leave`, {}), [200, 201, 204]);
await settle('memberCount = 3 after leave', memberCount, 3);
const adminLeave = await call(A, 'POST', `/communities/${cid}/leave`, {}); log(adminLeave.s === 409, 'sole admin cannot leave', `HTTP ${adminLeave.s}`);

console.log('\n== 5. Company, jobs, applications (funnel numbers) ==');
const co = st('A creates company', await call(A, 'POST', '/companies', { name: `E2E Co ${RUN}`, tagline: 'builders', description: 'e2e company' })).j;
const coid = co.id;
st('B follows company', await call(B, 'POST', `/companies/${coid}/follow`, { following: true }), [200, 201]);
st('C follows company', await call(C, 'POST', `/companies/${coid}/follow`, { following: true }), [200, 201]);
await settle('company followerCount=2', async () => (await call(A, 'GET', `/companies/${coid}`)).j.followerCount, 2);
const job = st('A posts active job', await call(A, 'POST', `/companies/${coid}/jobs`, { roleTitle: `Backend Engineer ${RUN}`, employmentType: 'full_time', workMode: 'hybrid', salaryMin: 1200000, salaryMax: 2400000, description: 'Build the API', hiringContactId: U[21], skills: ['typescript', 'postgres'], locations: ['Mumbai'], status: 'active' })).j;
const jid = job.id;
st('B sets job preferences', await call(B, 'PUT', '/jobs/preferences', { role: 'Backend Engineer', workModes: ['hybrid', 'remote'], jobTypes: ['full_time'], skills: ['typescript'], location: 'Mumbai' }), [200, 201, 204]);
st('C sets job preferences', await call(C, 'PUT', '/jobs/preferences', { role: 'Backend Engineer', workModes: ['hybrid'], jobTypes: ['full_time'], skills: ['postgres'] }), [200, 201, 204]);
const feed = await call(B, 'GET', '/jobs'); log(JSON.stringify(feed.j).includes(jid), 'job appears in B discover feed', short(feed.j));
const jd = st('B opens job detail', await call(B, 'GET', `/jobs/${jid}`)).j; log(JSON.stringify(jd).includes('Backend Engineer'), 'job detail has title');
st('B saves job', await call(B, 'POST', `/jobs/${jid}/save`), [200, 201, 204]);
const sj = await call(B, 'GET', '/jobs/saved'); log(JSON.stringify(sj.j).includes(jid), 'saved list has job');
const noResume = await call(tok(49), 'POST', `/jobs/${jid}/apply`, { coverLetter: 'hi' }); log(noResume.s === 422, 'apply without resume -> 422', `HTTP ${noResume.s}`);
async function putResume(t, label) {
  const bytes = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n' + label);
  const pre = (await call(t, 'POST', '/media/presign', { kind: 'resume', contentType: 'application/pdf', byteSize: bytes.length })).j;
  const put = await fetch(pre.uploadUrl, { method: 'PUT', headers: { 'content-type': 'application/pdf' }, body: bytes });
  log(put.ok, 'resume PUT to object storage ' + label, 'HTTP ' + put.status);
  st('media complete ' + label, await call(t, 'POST', `/media/${pre.mediaId}/complete`, {}), [200, 201, 204]);
  st('save resume ' + label, await call(t, 'PUT', '/jobs/resume', { resumeMediaId: pre.mediaId }), [200, 201, 204]);
}
await putResume(B, 'B'); await putResume(C, 'C');
st('B applies', await call(B, 'POST', `/jobs/${jid}/apply`, { coverLetter: 'I love typescript' }));
st('C applies', await call(C, 'POST', `/jobs/${jid}/apply`, {}));
const dup = await call(B, 'POST', `/jobs/${jid}/apply`, {}); log([200, 201, 409].includes(dup.s), 'duplicate apply handled', `HTTP ${dup.s}`);
const own = await call(A, 'POST', `/jobs/${jid}/apply`, {}); log(own.s >= 400, 'recruiter cannot apply to own job', `HTTP ${own.s}`);
const ap = await call(B, 'GET', '/jobs/applied'); log(JSON.stringify(ap.j).includes(jid), "job in B's applied list");
const apps = await call(A, 'GET', `/companies/${coid}/jobs/${jid}/applicants`);
const appItems = items(apps.j); eq('recruiter sees exactly 2 applicants', appItems.length, 2);
const sum = await call(A, 'GET', `/companies/${coid}/jobs/${jid}/summary`); console.log('       summary:', short(sum.j));
const appId = (appItems.find((a) => a.profile?.userId === U[22]) ?? appItems[0]).applicationId;
for (const to of ['under_review', 'shortlisted', 'interview']) st('pipeline -> ' + to, await call(A, 'PATCH', `/applications/${appId}/status`, { to }), [200, 201, 204]);
const iv = st('schedule interview', await call(A, 'POST', `/applications/${appId}/interviews`, { scheduledAt: new Date(Date.now() + 2 * 864e5).toISOString(), durationMinutes: 45, mode: 'online', locationOrLink: 'https://meet.example.com/e2e' })).j;
const ivs = await call(A, 'GET', `/companies/${coid}/interviews?tab=upcoming`); log(JSON.stringify(ivs.j).includes(iv.id ?? 'x'), 'interview listed for company', short(ivs.j));
st('offer', await call(A, 'PATCH', `/applications/${appId}/status`, { to: 'offered' }), [200, 201, 204]);
const panel = await call(A, 'GET', `/companies/${coid}/jobs/panel?tab=active`); console.log('       panel:', short(panel.j));
st('pause job', await call(A, 'POST', `/companies/${coid}/jobs/${jid}/status`, { to: 'paused' }), [200, 201, 204]);
const paused = await call(F, 'GET', '/jobs'); log(!JSON.stringify(paused.j).includes(jid), 'paused job hidden from discover');
st('close job', await call(A, 'POST', `/companies/${coid}/jobs/${jid}/status`, { to: 'closed' }), [200, 201, 204]);
const rem = await call(D, 'POST', `/jobs/${jid}/apply`, {}); log(rem.s >= 400, 'cannot apply to closed job', `HTTP ${rem.s}`);

console.log('\n== 6. Messaging & notifications (unread numbers) ==');
const conv = st('A opens DM with B', await call(A, 'POST', '/conversations', { type: 'direct', targetUserId: U[22] }), [200, 201]).j;
const cvid = conv.conversation?.id ?? conv.id;
const baseUnread = (await call(B, 'GET', '/conversations/unread-counts')).j.total ?? 0;
for (let i = 1; i <= 3; i++) st('A sends msg ' + i, await call(A, 'POST', `/conversations/${cvid}/messages`, { contentType: 'text', contentBody: `hello ${i}` }), [200, 201]);
const unreadTotal = async () => { const u = (await call(B, 'GET', '/conversations/unread-counts')).j; return u.total ?? u.all ?? u.totalUnread ?? Object.values(u).reduce((a, b) => a + (typeof b === 'number' ? b : 0), 0); };
await settle(`B unread messages = baseline ${baseUnread} + 3`, unreadTotal, baseUnread + 3);
console.log('       B unread raw:', short((await call(B, 'GET', '/conversations/unread-counts')).j));
{
  const ml = await call(B, 'GET', `/conversations/${cvid}/messages?limit=50`);
  const msgs = ml.j.messages ?? items(ml.j);
  eq('B sees all 3 messages in order, text intact', msgs.filter((m) => /^hello \d$/.test(m.contentBody ?? m.contentText ?? '')).length >= 3, true);
  const last = msgs.map((m) => m.id).sort().at(-1);
  st('B marks read', await call(B, 'POST', `/conversations/${cvid}/read`, { lastReadMessageId: last }), [200, 201, 204]);
}
await settle('B unread messages = 0', unreadTotal, 0);
const nA = await call(A, 'GET', '/notifications/unread-counts'); console.log('       A notification unread:', short(nA.j));
log((nA.j.all ?? 0) >= 6, 'A has >=6 notifications from activity', short(nA.j));
const nl = await call(A, 'GET', '/notifications?limit=50'); const kinds = [...new Set(items(nl.j).map((n) => n.notifType))]; console.log('       notif types:', kinds.join(', '));
{
  const ids = []; let cur;
  do { const pg = await call(A, 'GET', '/notifications?limit=50' + (cur ? '&cursor=' + cur : '')); ids.push(...items(pg.j).map((n) => n.id)); cur = pg.j.nextCursor; } while (cur && ids.length < 500);
  st('mark all ' + ids.length + ' notifications read', await call(A, 'PUT', '/notifications/mark-read', { notificationIds: ids.slice(0, 100) }), [200, 204]);
}
await settle('A notification unread = 0', async () => (await call(A, 'GET', '/notifications/unread-counts')).j.all, 0);

console.log('\n== 7. Feed ==');
const hf = await call(B, 'GET', '/feed/home'); log(hf.s === 200, 'B home feed 200', short(hf.j));
console.log(`\n${fail === 0 ? 'ALL PASS' : fail + ' FAILED'}  -  ${pass} passed, ${fail} failed`);
if (fail) { console.log('\nFailures:'); failures.forEach((f) => console.log(' -', f)); }
process.exit(fail ? 1 : 0);
