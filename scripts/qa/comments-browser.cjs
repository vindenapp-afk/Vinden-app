const fs = require("node:fs"),
  path = require("node:path"),
  http = require("node:http"),
  assert = require("node:assert/strict");
const { chromium } = require("playwright");
const root = path.resolve(__dirname, "../.."),
  bundle = path.resolve(root, process.env.QA_WEB_DIRECTORY || ".local/reliability/comments-web"),
  out = path.join(root, ".local/reliability/comments-browser");
fs.mkdirSync(out, { recursive: true });
const report = {
  scope: "Isolated browser fixtures; no live account writes",
  widths: [],
  status: "RUNNING",
};
async function run(browser, base, width) {
  const page = await browser.newPage({ viewport: { width, height: 852 } });
  page.setDefaultTimeout(15000);
  const user = {
      id: "qa-self",
      firstName: "Alex",
      lastName: "Tester",
      username: "qa-self",
      isOnboardingComplete: true,
    },
    author = {
      id: "qa-author",
      firstName: "Ananya",
      lastName: "Mehta",
      username: "ananya",
    };
  const post = {
    id: "qa-post",
    postType: "text",
    author,
    contentText: "A design discussion for the community.",
    createdAt: new Date().toISOString(),
    media: [],
    counts: { like: 0, comment: 0, repost: 0 },
    connectionState: "none",
  };
  let rows = [],
    calls = [],
    errors = [],
    fail = false;
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("**/socket.io/**", (r) => r.abort());
  // All raster images fail deliberately: action icons must still render.
  await page.route(/\.(png|jpg|jpeg)(\?.*)?$/, (r) => r.abort());
  await page.route("**/api/v1/**", async (r) => {
    const req = r.request(),
      endpoint = new URL(req.url()).pathname.replace(/^.*\/api\/v1/, ""),
      method = req.method(),
      body = req.postDataJSON();
    let result = { items: [], total: 0 },
      status = 200;
    calls.push({ endpoint, method, body });
    if (endpoint.startsWith("/auth/"))
      result = { token: "qa-comments-token", route: "home", user };
    else if (endpoint === "/feed/home")
      result = { items: [post], nextCursor: null };
    else if (endpoint === "/posts/qa-post") result = post;
    else if (endpoint === "/posts/qa-post/comments") {
      if (method === "POST") {
        if (fail) {
          status = 503;
          result = { message: "QA comment failed" };
        } else {
          const comment = {
            id: "qa-comment-" + rows.length,
            author: user,
            contentText: body.contentText,
            parentCommentId: body.parentCommentId ?? null,
            depth: body.parentCommentId ? 1 : 0,
            likeCount: 0,
            likedByViewer: false,
            createdAt: new Date().toISOString(),
          };
          rows.push(comment);
          result = comment;
        }
      } else result = { comments: rows, nextCursor: null };
    } else if (endpoint.startsWith("/comments/")) {
      const id = endpoint.split("/")[2],
        row = rows.find((c) => c.id === id);
      if (endpoint.endsWith("/like")) {
        row.likedByViewer = method === "POST";
        row.likeCount = row.likedByViewer ? 1 : 0;
      } else if (method === "DELETE") {
        row.isDeleted = true;
      }
      result = { success: true };
    }
    await r.fulfill({
      status,
      contentType: "application/json",
      body: JSON.stringify(result),
    });
  });
  const button = (name) => page.getByRole("button", { name, exact: true }),
    shot = (name) =>
      page.screenshot({
        path: path.join(out, name + "-" + width + ".png"),
        fullPage: true,
      });
  try {
    await page.goto(base + "/login?email=qa%40example.test");
    await page.getByPlaceholder("Enter password").fill("QA-Test123!");
    await page.getByText("Continue", { exact: true }).click();
    await button("Filter feed").waitFor();
    await button("More options").click();
    for (const label of [
      "Send",
      "Share",
      "Save",
      "Copy Link",
      "Mute",
      "See Less",
      "Report",
    ]) {
      const svg = button(label).locator("svg");
      await svg.waitFor();
      assert((await svg.locator("path").getAttribute("d")).length > 5);
      const box = await svg.boundingBox();
      assert(box.width > 20 && box.height > 20);
    }
    await page.waitForTimeout(400);
    await shot("options-with-images-blocked");
    await page.goto(base + "/posts/qa-post/comments");
    await page.getByText("Start the conversation", { exact: true }).waitFor();
    await shot("empty");
    assert(await button("Send comment").isDisabled());
    await page.getByLabel("Comment", { exact: true }).fill("My first comment");
    await button("Send comment").click();
    await page.waitForFunction(() => document.querySelector('[aria-label="Comment"]').value === "");
    await page.getByText("My first comment", { exact: true }).waitFor();
    assert.equal(rows.length, 1);
    await button("Like comment by Alex Tester").click();
    await button("Unlike comment by Alex Tester").waitFor();
    await button("Unlike comment by Alex Tester").click();
    await button("Like comment by Alex Tester").waitFor();
    await button("Reply to Alex Tester").click();
    await button("Cancel reply").click();
    assert.equal(await button("Cancel reply").count(), 0);
    await button("Reply to Alex Tester").click();
    await page.getByLabel("Comment", { exact: true }).fill("A threaded reply");
    await button("Send comment").click();
    await page.waitForFunction(() => document.querySelector('[aria-label="Comment"]').value === "");
    await page.getByText("A threaded reply", { exact: true }).waitFor();
    assert.equal(rows[1].parentCommentId, rows[0].id);
    await page.waitForTimeout(200);
    await shot("thread");
    fail = true;
    await page.getByLabel("Comment", { exact: true }).fill("Retry my comment");
    await button("Send comment").click();
    await page.getByText("QA comment failed", { exact: true }).waitFor();
    assert.equal(
      await page.getByLabel("Comment", { exact: true }).inputValue(),
      "Retry my comment",
    );
    fail = false;
    await button("Send comment").click();
    await page.waitForFunction(() => document.querySelector('[aria-label="Comment"]').value === "");
    await page.getByText("Retry my comment", { exact: true }).waitFor();
    await button("Delete comment by Alex Tester").first().click();
    await button("Cancel").click();
    assert(!rows[0].isDeleted);
    await button("Delete comment by Alex Tester").first().click();
    await button("Confirm delete comment").click();
    await page
      .getByText("This comment was deleted.", { exact: true })
      .waitFor();
    assert(rows[0].isDeleted);
    await page.reload();
    await page.getByText("A threaded reply", { exact: true }).waitFor();
    assert.equal(
      await page.evaluate(
        () =>
          getComputedStyle(
            document.querySelector('[aria-label="Comment"]').parentElement,
          ).backgroundColor,
      ),
      "rgba(0, 0, 0, 0)",
    );
    assert.deepEqual(errors, []);
    report.widths.push({
      width,
      status: "PASS",
      checks: [
        "inline icons visible with image requests blocked",
        "white empty/thread states",
        "create and reload",
        "like/unlike",
        "reply/cancel",
        "failed write retains draft and retry",
        "delete confirmation/cancel",
      ],
      pageErrors: errors,
    });
    console.log(width + ": comments and icons passed");
  } catch (e) {
    await shot("failure");
    report.widths.push({
      width,
      status: "FAIL",
      error: e.stack,
      pageErrors: errors,
    });
    throw e;
  } finally {
    await page.close();
  }
}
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
  const browser = await chromium.launch();
  try {
    for (const width of [320, 393])
      await run(browser, "http://127.0.0.1:" + server.address().port, width);
    report.status = "PASS";
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
}
const keepAlive = setInterval(() => {}, 1000);
main()
  .catch((e) => {
    report.status = "FAIL";
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => {
    clearInterval(keepAlive);
    fs.writeFileSync(
      path.join(out, "report.json"),
      JSON.stringify(report, null, 2),
    );
  });
