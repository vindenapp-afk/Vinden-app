// Visual/interaction fixtures only. Real persistence is verified separately by
// backend/test/integration/reliability-journeys.test.ts.
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { PNG } = require('pngjs');
const root = path.resolve(__dirname, '../..');
const bundle = path.resolve(root, process.env.QA_WEB_DIRECTORY || '.local/reliability/home-deep-web');
const out = path.join(root, '.local/reliability/home-browser');
fs.mkdirSync(out, { recursive: true });
const report = { scope: 'Isolated browser fixtures; no working backend data changed', widths: [], status: 'RUNNING' };
const image = (width, height) => {
  const png = new PNG({ width, height });
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const i = (y * width + x) * 4;
    png.data[i] = 55 + Math.round(160 * x / width);
    png.data[i + 1] = 90 + Math.round(130 * y / height);
    png.data[i + 2] = 200;
    png.data[i + 3] = 255;
  }
  return 'data:image/png;base64,' + PNG.sync.write(png).toString('base64');
};
const landscape = image(900, 600), portrait = image(600, 900);
function fixture() {
  const user = { id: 'qa-self', firstName: 'Alexandertheverylongfirstname', lastName: 'Tester', username: 'qa-self', isOnboardingComplete: true };
  const author = { id: 'qa-author', firstName: 'Ananya', lastName: 'Mehta', username: 'ananya', headline: 'Founder and product designer at a very long company name', isVerified: true };
  const base = { author, postType: 'media', createdAt: new Date().toISOString(), counts: { like: 250, comment: 140, repost: 140 }, connectionState: 'none', myReaction: null };
  return {
    user, mode: 'normal', failReact: false, failRefresh: false, failPage: false, brokenRecovered: false, calls: [],
    items: [
      { ...base, id: 'qa-media', contentText: 'A long update that deserves space to breathe. '.repeat(9), media: [{ url: landscape }, { url: portrait }] },
      { ...base, id: 'qa-portrait', contentText: 'A portrait photo should retain its original proportions.', media: [{ url: portrait }] },
      { ...base, id: 'qa-own', author: user, contentText: 'My editable post.', postType: 'text', media: [] },
      { ...base, id: 'qa-work', postType: 'work', title: 'Redesigning a college website', summary: 'Research, interface design and a working prototype.', media: [] },
      { ...base, id: 'qa-event', postType: 'event', contentText: '', event: { eventId: 'qa-event-detail', title: 'Design conversations', startAt: '2026-11-20T12:30:00Z', timezone: 'Asia/Calcutta', venue: 'Bengaluru', attendeeCount: 12 }, media: [] },
      { ...base, id: 'qa-broken', contentText: 'A recoverable image failure.', media: [{ url: 'http://qa.invalid/__qa/broken.png' }] },
    ],
    blog: null,
  };
}
async function run(browser, baseUrl, width) {
  const state = fixture();
  const page = await browser.newPage({ viewport: { width, height: 852 }, deviceScaleFactor: 1 });
  page.setDefaultTimeout(20000);
  const errors = [], checks = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.route('**/socket.io/**', r => r.abort());
  await page.route('**/__qa/broken.png', async r => state.brokenRecovered ? r.fulfill({ status: 200, contentType: 'image/png', body: Buffer.from(landscape.split(',')[1], 'base64') }) : r.fulfill({ status: 404, body: '' }));
  await page.route('**/api/v1/**', async route => {
    const req = route.request(), url = new URL(req.url()), endpoint = url.pathname.replace(/^.*\/api\/v1/, '');
    const method = req.method(), body = req.postDataJSON();
    state.calls.push({ endpoint, method, body: endpoint.startsWith('/auth/') ? '[omitted]' : body });
    let result = { items: [], total: 0 }, status = 200;
    if (endpoint === '/auth/login' || endpoint === '/auth/me') result = { token: 'qa-visual-token', route: 'home', user: state.user };
    else if (endpoint === '/feed/home') {
      if (state.mode === 'loading') await new Promise(resolve => setTimeout(resolve, 2000));
      if (state.mode === 'error' || state.failRefresh || (state.failPage && url.searchParams.has('cursor'))) { status = 503; result = { message: 'QA feed temporarily unavailable' }; }
      else result = { items: state.mode === 'empty' ? [] : state.mode === 'pagination' ? url.searchParams.has('cursor') ? state.items.slice(1) : state.items.slice(0, 1) : state.items, isEmpty: state.mode === 'empty', nextCursor: state.mode === 'pagination' && !url.searchParams.has('cursor') ? 'qa-next' : null };
    } else if (endpoint === '/notifications/unread-counts') result = { all: 123 };
    else if (endpoint === '/conversations/unread-counts') result = { conversations: {}, total: 2 };
    else if (endpoint === '/conversations') result = { conversations: [{ conversationId: 'qa-chat', type: 'direct', peer: { name: 'Lena', userId: 'qa-lena' }, lastMessagePreview: 'Hello', unreadCount: 0 }], nextCursor: null };
    else if (endpoint === '/conversations/qa-chat/messages' && method === 'POST') result = { message: { id: 'qa-sent', contentBody: body.contentBody } };
    else if (endpoint === '/connections' && method === 'GET') result = { connections: [{ id: 'qa-connection', user: { id: 'qa-author' }, state: 'accepted' }], nextCursor: null };
    else if (endpoint === '/connections' && method === 'POST') { state.items.forEach(item => { if (item.author.id === body.targetUserId) item.connectionState = 'pending'; }); result = { id: 'qa-connection', state: 'pending' }; }
    else if (endpoint === '/connections/qa-connection' && method === 'DELETE') { state.items.forEach(item => { if (item.author.id === 'qa-author') item.connectionState = 'none'; }); result = { success: true }; }
    else if (/^\/posts\/[^/]+\/react$/.test(endpoint)) {
      const item = state.items.find(item => item.id === endpoint.split('/')[2]);
      if (state.failReact) { state.failReact = false; status = 500; result = { message: 'QA reaction failed' }; }
      else { const had = !!item.myReaction; item.myReaction = method === 'DELETE' ? null : body.reactionType; item.counts.like += !!item.myReaction && !had ? 1 : !item.myReaction && had ? -1 : 0; result = { reacted: !!item.myReaction }; }
    } else if (/^\/posts\/[^/]+\/save$/.test(endpoint)) { const item = state.items.find(item => item.id === endpoint.split('/')[2]); item.isSaved = !item.isSaved; result = { saved: item.isSaved }; }
    else if (/^\/posts\/[^/]+\/repost$/.test(endpoint)) { const item = state.items.find(item => item.id === endpoint.split('/')[2]); item.isReposted = !item.isReposted; item.counts.repost += item.isReposted ? 1 : -1; result = { reposted: item.isReposted }; }
    else if (endpoint === '/posts/qa-own') {
      const item = state.items.find(item => item.id === 'qa-own');
      if (method === 'PATCH') item.contentText = body.contentText;
      if (method === 'DELETE') state.items = state.items.filter(item => item.id !== 'qa-own');
      result = item;
    } else if (endpoint === '/blogs' && method === 'POST') {
      state.blog = { ...body, id: 'qa-article', author: state.user, counts: { like: 0 }, createdAt: new Date().toISOString() };
      result = state.blog;
    } else if (endpoint === '/blogs/qa-article') { if (method === 'PATCH') Object.assign(state.blog, body); result = state.blog; }
    await route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(result), headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' } });
  });
  const button = name => page.getByRole('button', { name, exact: true });
  const shot = name => page.screenshot({ path: path.join(out, name + '-' + width + '.png') });
  try {
    await page.goto(baseUrl + '/login?email=qa%40example.test', { waitUntil: 'domcontentloaded' });
    await page.getByPlaceholder('Enter password').fill('Qa-Visual123!');
    await page.getByText('Continue', { exact: true }).click();
    await button('Filter feed').waitFor();
    await page.getByText('A portrait photo should retain its original proportions.', { exact: true }).first().waitFor();
    await page.evaluate(() => document.fonts.ready);
    for (const name of ['Open your profile', 'Search', 'Notifications, 123 unread', 'Messages, 2 unread', 'Filter feed', 'Add new']) {
      const box = await button(name).boundingBox();
      assert(box && box.height >= 44 && box.x >= 0 && box.x + box.width <= width + 1, name + ' bounds');
    }
    assert.equal(await page.getByText('99+', { exact: true }).count(), 1);
    const mark = page.getByLabel('Hatch feed', { exact: true });
    assert(await mark.evaluate(el => { const img = el.tagName === 'IMG' ? el : el.querySelector('img'); return !!img && img.complete && img.naturalWidth > 0; }), 'bundled feed mark loads');
    await shot('home'); checks.push('header, branding, badges, long names and touch targets');
    const landscapeBox = await button('Open post image 1').first().boundingBox();
    assert(landscapeBox.height / landscapeBox.width < 0.8, 'landscape dimensions retained');
    await button('Next image').click();
    await page.getByText('2 / 2', { exact: true }).waitFor();
    await page.waitForTimeout(400);
    const portraitBox = await button('Open post image 2').boundingBox();
    assert(portraitBox.height / portraitBox.width > 1.4, 'portrait dimensions retained');
    await button('Previous image').click();
    checks.push('landscape/portrait proportions and gallery navigation');
    await button('Read more').first().click(); await button('Read less').first().waitFor(); await button('Read less').first().click();
    checks.push('expand and collapse full post text');
    const react = button('React').first();
    for (const key of ['like', 'celebrate', 'support', 'love', 'insightful', 'funny']) {
      const box = await react.boundingBox();
      await page.mouse.move(box.x + 12, box.y + 12); await page.mouse.down(); await page.waitForTimeout(400); await page.mouse.up();
      for (const option of ['like', 'celebrate', 'support', 'love', 'insightful', 'funny']) {
        const choice = await button('React ' + option).boundingBox();
        assert(choice && choice.width >= 44 && choice.x >= 0 && choice.x + choice.width <= width + 1, 'reaction choice bounds');
      }
      if (key === 'like') await shot('reactions');
      await button('React ' + key).click();
      await page.getByLabel('Reaction ' + key, { exact: true }).waitFor();
    }
    await react.click(); state.failReact = true; await react.click();
    await page.getByText('QA reaction failed', { exact: true }).first().waitFor();
    assert.equal(state.items[0].myReaction, null); checks.push('six reactions, removal and failed-write rollback');
    await button('Filter feed').click(); await shot('filters');
    for (const name of ['All', 'Post', 'Short', 'Work', 'Blog', 'Podcast', 'Event', 'Product']) {
      const box = await button(name).boundingBox(); assert(box && box.x >= 0 && box.x + box.width <= width + 1, 'filter bounds ' + name);
    }
    await button('Work').click(); await button('View work and vouches').waitFor();
    assert.equal(await button('React').count(), 0, 'works do not call unsupported like API');
    await button('Filter feed').click(); await button('Product').click(); await button('Show all posts').click();
    checks.push('filters, filtered empty state and work action semantics');
    await button('More options').first().click(); await shot('options');
    for (const name of ['Send', 'Share', 'Save', 'Copy Link', 'Mute', 'See Less', 'Report']) {
      const box = await button(name).boundingBox(); assert(box && box.x >= 0 && box.x + box.width <= width + 1, 'options bounds ' + name);
    }
    await button('Save').click(); await button('More options').first().click(); await button('Unsave').click();
    await button('More options').first().click(); await button('Send').click(); await button('Send to Lena').click();
    await page.getByText('Post sent.', { exact: true }).waitFor();
    assert(state.calls.some(call => call.endpoint === '/conversations/qa-chat/messages' && call.method === 'POST' && call.body.contentBody.includes('/posts/qa-media')));
    checks.push('save/unsave, responsive options and sending a post through messaging');
    await button('More options').first().click(); await button('Report').click(); await button('Spam').click();
    await page.getByText('Post reported.', { exact: true }).waitFor();
    assert(state.calls.some(call => call.endpoint === '/posts/qa-media/report' && call.body.reason === 'Spam'));
    checks.push('report reasons wired to the selected post');
    await page.goto(baseUrl + '/posts/qa-own/edit');
    await page.getByLabel('Edit post text').fill('Edited from the real screen.'); await button('Save').click();
    assert.equal(state.items.find(item => item.id === 'qa-own').contentText, 'Edited from the real screen.'); checks.push('own-post editing wired to PATCH');
    await page.goto(baseUrl + '/home'); await button('Add new').click(); await shot('add-new');
    assert.equal(await button('Add Podcast Coming soon').getAttribute('aria-disabled'), 'true');
    await button('Write a Blog').click();
    assert.equal(await button('Publish').getAttribute('aria-disabled'), 'true');
    await page.getByLabel('Article title').fill('An actual article'); await page.getByLabel('Article content').fill('Written through the article editor.');
    await button('Publish').click(); await page.getByText('Written through the article editor.', { exact: true }).waitFor();
    await button('Edit').click(); await page.getByLabel('Article content').fill('Updated through the editor.'); await button('Save').click();
    await page.getByText('Updated through the editor.', { exact: true }).waitFor(); checks.push('article creation, required fields, reader and edit');
    state.items.forEach(item => { if (item.author.id === 'qa-author') item.connectionState = 'accepted'; });
    await page.goto(baseUrl + '/home'); await button('More options').first().click(); await button('Disconnect').click();
    assert.equal(state.calls.filter(call => call.method === 'DELETE' && call.endpoint.startsWith('/connections/')).length, 0);
    await button('Close').click();
    await button('More options').first().click(); await button('Disconnect').click(); await button('Disconnect').click();
    await page.getByText('Connection removed.', { exact: true }).waitFor();
    assert(state.calls.some(call => call.method === 'DELETE' && call.endpoint === '/connections/qa-connection'));
    checks.push('disconnect confirmation, cancel and graph update');
    await button('Retry image 1').click({ trial: true });
    await shot('image-error'); state.brokenRecovered = true; await button('Retry image 1').click();
    await page.waitForTimeout(300); assert.equal(await page.getByText('Image unavailable', { exact: true }).count(), 0);
    checks.push('broken-image placeholder and retry');
    state.mode = 'pagination'; state.failPage = true; await page.reload();
    await button('More options').first().waitFor();
    await page.mouse.move(width / 2, 600);
    await page.mouse.wheel(0, 1800);
    await button('Retry loading posts').waitFor(); await shot('pagination-error');
    state.failPage = false; await button('Retry loading posts').click(); await page.getByText('You are all caught up', { exact: true }).waitFor();
    state.failRefresh = true; await button('Refresh feed').click(); await page.getByText('Could not refresh your feed. Your loaded posts are still here.', { exact: true }).waitFor();
    state.failRefresh = false; await button('Refresh again').click(); await page.waitForTimeout(400);
    checks.push('pagination failure/retry and cached-data refresh recovery');
    state.mode = 'loading'; await page.goto(baseUrl + '/home'); await page.getByLabel('Loading your feed', { exact: true }).waitFor();
    await button('Filter feed').waitFor(); await button('Add new').waitFor(); await shot('loading');
    state.mode = 'normal'; await button('More options').first().waitFor();
    state.mode = 'empty'; await page.reload(); await page.getByText('Make yourself at home', { exact: true }).waitFor(); await shot('empty');
    await button('Create your first post').waitFor(); await button('Explore communities').waitFor(); await button('Refresh feed').click();
    checks.push('loading shell, actionable empty feed and explicit refresh');
    state.mode = 'error'; await page.reload(); await page.getByText('Your feed could not load', { exact: true }).waitFor();
    await button('Filter feed').waitFor(); await button('Add new').waitFor(); await shot('error');
    state.mode = 'normal'; await button('Try again').click(); await button('More options').first().waitFor();
    checks.push('initial request failure and retry without losing navigation');
    assert.equal(errors.length, 0, errors.join('\n'));
    report.widths.push({ width, status: 'PASS', checks, pageErrors: errors });
    console.log(width + ': ' + checks.length + ' home interaction groups passed');
  } catch (error) {
    await shot('failure').catch(() => {});
    report.widths.push({ width, status: 'FAIL', checks, pageErrors: errors, error: error.stack });
    throw error;
  } finally { await page.close(); }
}
async function main() {
  assert(fs.existsSync(path.join(bundle, 'index.html')), 'Export Expo web before this check');
  const server = http.createServer((req, res) => {
    let file = path.resolve(bundle, '.' + decodeURIComponent(new URL(req.url, 'http://localhost').pathname));
    if (!file.startsWith(bundle + path.sep) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(bundle, 'index.html');
    res.setHeader('Content-Type', ({ '.html': 'text/html', '.js': 'application/javascript', '.png': 'image/png', '.ttf': 'font/ttf', '.woff2': 'font/woff2', '.json': 'application/json' })[path.extname(file)] || 'application/octet-stream');
    fs.createReadStream(file).pipe(res);
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const browser = await chromium.launch();
  try {
    for (const width of (process.env.QA_WIDTHS || '320,360,393,430').split(',').map(Number)) await run(browser, 'http://127.0.0.1:' + server.address().port, width);
    report.status = 'PASS';
  } finally { await browser.close(); await new Promise(resolve => server.close(resolve)); }
}
const keepAlive = setInterval(() => {}, 1000);
main().catch(error => { report.status = 'FAIL'; console.error(error); process.exitCode = 1; }).finally(() => { clearInterval(keepAlive); fs.writeFileSync(path.join(out, 'report.json'), JSON.stringify(report, null, 2)); });
