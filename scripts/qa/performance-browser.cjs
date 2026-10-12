const fs = require("node:fs"),
  path = require("node:path"),
  http = require("node:http"),
  assert = require("node:assert/strict");
const { performance } = require("node:perf_hooks"),
  { chromium } = require("playwright");
const root = path.resolve(__dirname, "../.."),
  bundle = path.resolve(
    root,
    process.env.QA_PERF_WEB_DIR || ".local/reliability/comments-web",
  ),
  out = path.join(root, ".local/reliability/performance");
fs.mkdirSync(out, { recursive: true });
const latency = Number(process.env.QA_API_LATENCY_MS || 120),
  report = {
    scope:
      "Production Expo web bundle, Chromium 393x852, isolated empty-data fixtures; each API response delayed " +
      latency +
      "ms. Not a physical-device or real-backend benchmark.",
    initialTargetMs: 1000,
    interactionTargetMs: 200,
    screens: [],
    interactions: [],
    status: "RUNNING",
  };
async function fixture(page) {
  const requests = [];
  await page.addInitScript(() =>
    localStorage.setItem("hatch-auth-token", "qa-perf-token"),
  );
  await page.route("**/socket.io/**", (r) => r.abort());
  await page.route("**/api/v1/**", async (r) => {
    const endpoint = new URL(r.request().url()).pathname.replace(
        /^.*\/api\/v1/,
        "",
      ),
      method = r.request().method();
    requests.push({ endpoint, method, startedAt: performance.now() });
    await new Promise((resolve) => setTimeout(resolve, latency));
    let result = {
      items: [],
      posts: [],
      events: [],
      works: [],
      communities: [],
      comments: [],
      recommendations: [],
      conversations: [],
      nextCursor: null,
      total: 0,
    };
    if (endpoint.startsWith("/auth/"))
      result = {
        user: {
          id: "qa-self",
          firstName: "QA",
          lastName: "Tester",
          username: "qa-self",
          isOnboardingComplete: true,
        },
        route: "home",
        token: "qa-perf-token",
      };
    else if (endpoint === "/settings/account")
      result = {
        email: "qa@example.test",
        mobile: "9876543210",
        countryCode: "+91",
        displayLanguage: "English",
        location: "Bengaluru",
      };
    else if (endpoint === "/settings/privacy")
      result = {
        showOnProfile: {
          email: false,
          phone: false,
          location: true,
          school: true,
          companies: true,
        },
        postsVisibility: "everyone",
        communityVisibility: "everyone",
        contactVisibility: "connections",
      };
    else if (endpoint === "/settings/notifications")
      result = {
        allEnabled: true,
        newFollowers: true,
        newConnections: true,
        mentions: true,
        messages: true,
        events: true,
      };
    else if (endpoint === "/jobs/preferences")
      result = {
        preferencesSet: true,
        preferences: {
          role: "Designer",
          workModes: [],
          jobTypes: [],
          location: null,
        },
      };
    else if (endpoint === "/posts/qa-post")
      result = {
        id: "qa-post",
        postType: "text",
        contentText: "Performance test post",
        author: {
          id: "qa-self",
          firstName: "QA",
          lastName: "Tester",
          username: "qa-self",
        },
        media: [],
        counts: { like: 0, comment: 0, repost: 0 },
        createdAt: new Date().toISOString(),
      };
    await r.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(result),
    });
  });
  return requests;
}
const screens = [
  ["/home", "Make yourself at home"],
  ["/community", "No communities to discover yet."],
  ["/events", "No events to show"],
  ["/work", "Explore what people are building"],
  ["/jobs", "No jobs match your preferences"],
  ["/settings/account", null],
  ["/settings/privacy", "Show on profile"],
  ["/settings/notifications", "General"],
  ["/settings/data-legal", "Download my data"],
  ["/posts/qa-post/comments", "Start the conversation"],
];
async function main() {
  const server = http.createServer((req, res) => {
    let file = path.resolve(
      bundle,
      "." + new URL(req.url, "http://localhost").pathname,
    );
    if (
      !file.startsWith(bundle + path.sep) ||
      !fs.existsSync(file) ||
      fs.statSync(file).isDirectory()
    )
      file = path.join(bundle, "index.html");
    res.setHeader(
      "Content-Type",
      {
        ".html": "text/html",
        ".js": "application/javascript",
        ".ttf": "font/ttf",
      }[path.extname(file)] || "application/octet-stream",
    );
    fs.createReadStream(file).pipe(res);
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = "http://127.0.0.1:" + server.address().port,
    browser = await chromium.launch();
  try {
    for (const [route, text] of screens) {
      const samples = [];
      let lastRequests = [];
      for (let run = 0; run < 3; run++) {
        const context = await browser.newContext({
            viewport: { width: 393, height: 852 },
          }),
          page = await context.newPage(),
          errors = [];
        page.on("pageerror", (e) => errors.push(e.message));
        const requests = await fixture(page);
        // Record paint in the page. Locator polling can add ~500ms and must
        // not be mistaken for application rendering time.
        await page.addInitScript(
          ({ text }) => {
            let marked = false;
            const observer = new MutationObserver(() => {
              if (marked || !document.body) return;
              const ready = text
                ? document.body.innerText.includes(text)
                : document.querySelector('[aria-label="Phone number"]');
              if (!ready) return;
              marked = true;
              observer.disconnect();
              requestAnimationFrame(() =>
                requestAnimationFrame(() => {
                  window.__hatchReadyMs = performance.now();
                }),
              );
            });
            observer.observe(document, {
              childList: true,
              subtree: true,
              attributes: true,
            });
          },
          { text },
        );
        const started = performance.now();
        await page.goto(base + route);
        if (text)
          await page
            .getByText(text, { exact: true })
            .first()
            .waitFor({ timeout: 15000 });
        else await page.getByLabel("Phone number", { exact: true }).waitFor();
        await page.evaluate(
          () =>
            new Promise((resolve) =>
              requestAnimationFrame(() => requestAnimationFrame(resolve)),
            ),
        );
        await page.waitForFunction(() => window.__hatchReadyMs != null);
        samples.push(
          Math.round(await page.evaluate(() => window.__hatchReadyMs)),
        );
        assert.deepEqual(errors, []);
        lastRequests = requests;
        await context.close();
      }
      const sorted = [...samples].sort((a, b) => a - b),
        entry = {
          route,
          coldLoadMs: samples,
          medianMs: sorted[1],
          maxMs: sorted[2],
          targetMet: sorted[2] < 1000,
        };
      if (route === "/community") {
        const calls = lastRequests.filter(
          (r) =>
            r.endpoint === "/communities/mine" ||
            r.endpoint === "/communities/recommended",
        );
        entry.independentRequestStartSpreadMs =
          calls.length === 2
            ? Math.round(Math.abs(calls[0].startedAt - calls[1].startedAt))
            : null;
      }
      if (route === "/posts/qa-post/comments") {
        const calls = lastRequests.filter(
          (r) =>
            r.endpoint === "/posts/qa-post" ||
            r.endpoint === "/posts/qa-post/comments",
        );
        entry.independentRequestStartSpreadMs =
          calls.length === 2
            ? Math.round(Math.abs(calls[0].startedAt - calls[1].startedAt))
            : null;
      }
      report.screens.push(entry);
      console.log(JSON.stringify(entry));
    }
    const context = await browser.newContext({
        viewport: { width: 393, height: 852 },
      }),
      page = await context.newPage();
    const requests = await fixture(page);
    await page.goto(base + "/settings");
    for (let visit = 0; visit < 3; visit++) {
      const before = requests.length,
        start = performance.now();
      await page.getByRole("button", { name: "Account", exact: true }).click();
      await page.getByLabel("Phone number", { exact: true }).waitFor();
      report.interactions.push({
        action: visit
          ? "cached account navigation"
          : "first account navigation",
        ms: Math.round(performance.now() - start),
        apiCalls: requests.length - before,
      });
      const fillStart = performance.now();
      await page.getByLabel("Location", { exact: true }).fill("Delhi");
      await page.getByRole("button", { name: "Update", exact: true }).waitFor();
      report.interactions.push({
        action: "edit account field",
        ms: Math.round(performance.now() - fillStart),
      });
      await page
        .getByRole("button", { name: "Close settings", exact: true })
        .click();
    }
    await page.goto(base + "/settings/notifications");
    await page
      .getByRole("switch", { name: "All notifications", exact: true })
      .waitFor();
    for (let i = 0; i < 6; i++) {
      const checked = await page
          .getByRole("switch", { name: "All notifications", exact: true })
          .isChecked(),
        start = performance.now();
      await page
        .getByRole("switch", { name: "All notifications", exact: true })
        .click();
      await page
        .getByRole("switch", {
          name: "All notifications",
          exact: true,
          checked: !checked,
        })
        .waitFor();
      report.interactions.push({
        action: "notification toggle",
        ms: Math.round(performance.now() - start),
      });
    }
    await context.close();
    // Verify the large-list path separately from empty-screen load timings.
    const stressContext = await browser.newContext({
      viewport: { width: 393, height: 852 },
    });
    const stressPage = await stressContext.newPage();
    await fixture(stressPage);
    await stressPage.route(
      "**/api/v1/communities/recommended",
      async (route) => {
        await new Promise((resolve) => setTimeout(resolve, latency));
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            communities: Array.from({ length: 1000 }, (_, index) => ({
              id: "stress-" + index,
              name: "Community " + index,
              description: "A realistic community description.",
              memberCount: index,
              visibility: "public",
            })),
          }),
        });
      },
    );
    await stressPage.goto(base + "/community");
    await stressPage.getByText("Community 0", { exact: true }).waitFor();
    await stressPage.waitForTimeout(200);
    const renderedCards = await stressPage
      .getByRole("button", { name: /^Join Community / })
      .count();
    await stressPage
      .getByRole("button", { name: "Search communities", exact: true })
      .click();
    const searchStarted = performance.now();
    await stressPage
      .getByRole("textbox", { name: "Search communities", exact: true })
      .fill("Community 999");
    await stressPage.getByText("Community 999", { exact: true }).waitFor();
    report.largeList = {
      totalCards: 1000,
      renderedCards,
      searchMs: Math.round(performance.now() - searchStarted),
    };
    report.largeList.targetMet =
      renderedCards < 100 && report.largeList.searchMs < 200;
    report.fonts = await stressPage.evaluate(() =>
      Array.from(document.fonts).map((face) => ({
        family: face.family,
        status: face.status,
      })),
    );
    await stressContext.close();
    const anonymousContext = await browser.newContext({
      viewport: { width: 393, height: 852 },
    });
    const anonymousPage = await anonymousContext.newPage();
    const anonymousErrors = [];
    anonymousPage.on("pageerror", (error) =>
      anonymousErrors.push(error.message),
    );
    await fixture(anonymousPage);
    await anonymousPage.addInitScript(() =>
      localStorage.removeItem("hatch-auth-token"),
    );
    await anonymousPage.route("**/*.woff", async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 250));
      await route.continue();
    });
    await anonymousPage.goto(base + "/settings/account");
    await anonymousPage.waitForURL(/\/(welcome|login)(\?|$)/, {
      timeout: 15000,
    });
    assert.deepEqual(anonymousErrors, []);
    assert.equal(
      await anonymousPage.getByLabel("Phone number", { exact: true }).count(),
      0,
    );
    report.anonymousStartup = { status: "PASS", pageErrors: anonymousErrors };
    await anonymousContext.close();
    report.status =
      report.screens.every((s) => s.targetMet) &&
      report.largeList.targetMet &&
      report.interactions
        .filter((i) => i.action !== "first account navigation")
        .every((i) => i.ms < 200)
        ? "TARGETS MET IN THIS BENCHMARK"
        : "TARGETS NOT FULLY MET";
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
}
const keepAlive = setInterval(() => {}, 1000);
main()
  .catch((e) => {
    report.status = "ERROR";
    report.error = e.stack;
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => {
    clearInterval(keepAlive);
    fs.writeFileSync(
      path.join(out, process.env.QA_PERF_REPORT || "baseline.json"),
      JSON.stringify(report, null, 2),
    );
  });
