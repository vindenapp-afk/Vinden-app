const fs = require("node:fs"),
  path = require("node:path"),
  http = require("node:http"),
  assert = require("node:assert/strict");
const { chromium } = require("playwright");
const root = path.resolve(__dirname, "../.."),
  bundle = path.resolve(root, process.env.QA_WEB_DIRECTORY || ".local/reliability/settings-web"),
  out = path.join(root, ".local/reliability/settings-browser");
fs.mkdirSync(out, { recursive: true });
const report = {
  scope: "Browser fixtures only; no live account data modified",
  widths: [],
  status: "RUNNING",
};
async function run(browser, base, width) {
  const page = await browser.newPage({ viewport: { width, height: 852 } });
  page.setDefaultTimeout(15000);
  const errors = [],
    writes = [];
  const sections = {
    account: {
      email: "tester@example.test",
      mobile: "9605691301",
      countryCode: "+91",
      displayLanguage: "English",
      location: "Bengaluru, India",
    },
    privacy: {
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
    },
    notifications: {
      allEnabled: true,
      newFollowers: true,
      newConnections: true,
      mentions: true,
      messages: true,
      events: true,
    },
  };
  let blocked = [
      {
        userId: "qa-blocked",
        name: "Arjun Verma",
        headline: "Founder at Terra Solutions",
      },
    ],
    fail = false;
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("**/socket.io/**", (r) => r.abort());
  await page.route("**/api/v1/**", async (r) => {
    const req = r.request(),
      endpoint = new URL(req.url()).pathname.replace(/^.*\/api\/v1/, ""),
      method = req.method(),
      body = req.postDataJSON();
    let result = { items: [], total: 0 },
      status = 200;
    if (endpoint.startsWith("/auth/"))
      result = {
        token: "qa-settings-token",
        route: "home",
        user: {
          id: "qa-self",
          firstName: "QA",
          lastName: "Tester",
          username: "qa-self",
          isOnboardingComplete: true,
        },
      };
    else if (endpoint === "/feed/home")
      result = { items: [], nextCursor: null };
    else if (endpoint === "/settings/blocked") result = { items: blocked };
    else if (endpoint === "/users/qa-blocked/block" && method === "DELETE") {
      blocked = [];
      result = { success: true };
    } else if (
      sections[endpoint.split("/")[2]] &&
      endpoint.split("/").length === 3
    ) {
      const section = endpoint.split("/")[2];
      if (method === "PUT") {
        writes.push({ section, body });
        if (fail) {
          status = 503;
          result = { message: "QA save failed" };
        } else Object.assign(sections[section], body);
      }
      if (status === 200) result = sections[section];
    } else if (endpoint.startsWith("/settings/account/")) {
      writes.push({ endpoint });
      result = { success: true };
    }
    await r.fulfill({
      status,
      contentType: "application/json",
      body: JSON.stringify(result),
    });
  });
  const button = (label) =>
    page.getByRole("button", { name: label, exact: true });
  const shot = (name) =>
    page.screenshot({
      path: path.join(out, name + "-" + width + ".png"),
      fullPage: true,
    });
  try {
    await page.goto(base + "/login?email=qa%40example.test");
    await page.getByPlaceholder("Enter password").fill("QA-Test123!");
    await page.getByText("Continue", { exact: true }).click();
    await button("Filter feed").waitFor();
    await page.goto(base + "/settings/account");
    await page.getByLabel("Phone number").waitFor();
    assert.equal(await button("Update").isDisabled(), true);
    await shot("account");
    await page.getByLabel("Phone number").fill("invalid");
    assert.equal(await button("Update").isDisabled(), true);
    await page.getByLabel("Phone number").fill("9876543210");
    await button("Update").click();
    await page.getByText("Account updated.", { exact: true }).waitFor();
    await page.reload();
    assert.equal(
      await page.getByLabel("Phone number").inputValue(),
      "9876543210",
    );
    await page.getByLabel("Location", { exact: true }).fill("Mumbai");
    fail = true;
    await button("Update").click();
    await page.getByText("QA save failed", { exact: true }).waitFor();
    assert.equal(
      await page.getByLabel("Location", { exact: true }).inputValue(),
      "Mumbai",
    );
    fail = false;
    await button("Update").click();
    await page.getByText("Account updated.", { exact: true }).waitFor();
    await page.goto(base + "/settings/privacy");
    await page.getByRole("switch", { name: "Email", exact: true }).click();
    await page.getByRole("switch", { name: "Phone No", exact: true }).click();
    await page
      .getByRole("radio", {
        name: "Posts visibility: Connections only",
        exact: true,
      })
      .click();
    const before = writes.filter((w) => w.section === "privacy").length;
    assert.equal(before, 0);
    await button("Update").click();
    await page
      .getByText("Privacy preferences updated.", { exact: true })
      .waitFor();
    assert.equal(sections.privacy.showOnProfile.email, true);
    assert.equal(sections.privacy.showOnProfile.phone, true);
    await shot("privacy");
    await button("Unblock").click();
    await page
      .getByText("You have not blocked anyone.", { exact: true })
      .waitFor();
    await page.goto(base + "/settings/notifications");
    await page
      .getByRole("switch", { name: "All notifications", exact: true })
      .click();
    await page.getByRole("switch", { name: "Messages", exact: true, checked: true }).waitFor();
    assert.equal(
      await page
        .getByRole("switch", { name: "Messages", exact: true })
        .isDisabled(),
      true,
    );
    await button("Update").click();
    await page
      .getByText("Notification preferences updated.", { exact: true })
      .waitFor();
    await shot("notifications-muted");
    await page
      .getByRole("switch", { name: "All notifications", exact: true })
      .click();
    await page.getByRole("switch", { name: "All notifications", exact: true, checked: true }).waitFor();
    assert.equal(
      await page
        .getByRole("switch", { name: "Messages", exact: true })
        .isChecked(),
      true,
    );
    await button("Update").click();
    await page
      .getByText("Notification preferences updated.", { exact: true })
      .waitFor();
    await shot("notifications");
    await page.goto(base + "/settings/data-legal");
    assert.equal(await button("Read again").first().isDisabled(), true);
    await shot("data-legal");
    await button("Request Export").click();
    await page
      .getByText("You will receive a notification when your export is ready.", {
        exact: true,
      })
      .waitFor();
    await button("Request Deletion").click();
    await button("Cancel").click();
    assert.equal(
      writes.filter((w) => w.endpoint === "/settings/account/delete").length,
      0,
    );
    await button("Request Deletion").click();
    await button("Confirm deletion").click();
    await button("Cancel deletion request").click();
    await button("Request Deletion").waitFor();
    await button("Close settings").click();
    await page.waitForTimeout(200);
    assert(!page.url().endsWith("/settings/data-legal"));
    assert.deepEqual(errors, []);
    report.widths.push({
      width,
      status: "PASS",
      checks: [
        "account validation/save/reload/error recovery",
        "batched privacy writes",
        "unblock list refresh",
        "notification master switch and preference preservation",
        "export, deletion confirmation/cancel/reversal",
        "close navigation",
      ],
      pageErrors: errors,
    });
    console.log(width + ": settings passed");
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
        ".png": "image/png",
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
