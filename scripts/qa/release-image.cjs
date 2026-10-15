// Local production-mode boot gate. All database/Redis resources are disposable.
const path = require("node:path");
const fs = require("node:fs");
const assert = require("node:assert/strict");
const { randomBytes } = require("node:crypto");
const { GenericContainer, Wait } = require("testcontainers");
const root = path.resolve(__dirname, "../..");
if (process.platform === "win32" && !process.env.PRISMA_SCHEMA_ENGINE_BINARY) {
  const installedEngine = path.join(
    root,
    "node_modules/@prisma/engines/schema-engine-windows.exe",
  );
  if (fs.existsSync(installedEngine))
    process.env.PRISMA_SCHEMA_ENGINE_BINARY = installedEngine;
}
require("ts-node").register({
  transpileOnly: true,
  project: path.join(root, "backend/tsconfig.json"),
});
const { hashPassword } = require(
  path.join(root, "backend/src/lib/auth/password.util.ts"),
);
const { setupTestContainers } = require(
  path.join(root, "backend/test/setup/test-containers.ts"),
);
const image = process.env.QA_RELEASE_IMAGE || "hatch-api:predeployment-audit";
const report = {
  image,
  scope:
    "Local built image in production mode with disposable PostgreSQL/Redis. External providers, deployment platform, TLS and domains are NOT VERIFIED.",
};
function reachable(value) {
  const url = new URL(value);
  url.hostname = "host.docker.internal";
  return url.toString();
}
(async () => {
  let services;
  let api;
  try {
    process.chdir(path.join(root, "backend"));
    services = await setupTestContainers();
    const auditEmail = "release-check@example.invalid";
    const auditPassword = randomBytes(18).toString("base64url") + "A1!";
    api = await new GenericContainer(image)
      .withEnvironment({
        NODE_ENV: "production",
        PROCESS_ROLE: "api",
        PORT: "3000",
        DATABASE_URL: reachable(process.env.DATABASE_URL),
        DIRECT_DATABASE_URL: reachable(process.env.DIRECT_DATABASE_URL),
        REDIS_CACHE_URL: reachable(process.env.REDIS_CACHE_URL),
        REDIS_QUEUE_URL: reachable(process.env.REDIS_QUEUE_URL),
        JWT_SECRET: randomBytes(32).toString("hex"),
        ADMIN_EMAIL: auditEmail,
        ADMIN_PASSWORD_HASH: await hashPassword(auditPassword),
        S3_BUCKET: "isolated-release-check",
        S3_REGION: "ap-south-1",
        CLOUDFRONT_DOMAIN: "cdn.example.invalid",
        AI_SERVICE_URL: "http://ai.example.invalid:8000",
        AI_SERVICE_TOKEN: randomBytes(32).toString("hex"),
        SMTP_URL: "smtp://mail.example.invalid:587",
        // Production refuses to boot without an allowlist (API public origin).
        CORS_ORIGINS: "https://api.example.invalid",
        LOAD_TEST_AUTH_BYPASS: "false",
        LINK_PREVIEW_ENABLED: "false",
        OTEL_SDK_DISABLED: "true",
      })
      .withExposedPorts(3000)
      .withWaitStrategy(Wait.forHttp("/api/v1/ready", 3000).forStatusCode(200))
      .withStartupTimeout(90000)
      .start();
    const base = `http://${api.getHost()}:${api.getMappedPort(3000)}/api/v1`;
    for (const route of ["/health", "/ready"]) {
      const response = await fetch(base + route, {
        signal: AbortSignal.timeout(5000),
      });
      assert.equal(response.status, 200);
      const body = await response.json();
      assert.equal(body.status, "ok");
      report[route.slice(1)] = { status: response.status };
    }
    assert.equal((await fetch(base + "/auth/me")).status, 401);
    assert.equal(
      (
        await fetch(base + "/auth/me", {
          headers: { authorization: "Bearer loadtest:fake-account" },
        })
      ).status,
      401,
    );
    report.unauthenticatedAndBypassRequests = "REJECTED";
    const login = await fetch(base + "/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: auditEmail, password: auditPassword }),
      signal: AbortSignal.timeout(5000),
    });
    assert.equal(login.status, 200);
    const { token } = await login.json();
    assert.equal(typeof token, "string");
    const authorized = { authorization: `Bearer ${token}` };
    assert.equal(
      (await fetch(base + "/auth/me", { headers: authorized })).status,
      200,
    );
    const sessions = await fetch(base + "/auth/sessions", {
      headers: authorized,
    });
    assert.equal(sessions.status, 200);
    assert.equal((await sessions.json()).sessions.length, 1);
    assert.equal(
      (
        await fetch(base + "/auth/logout", {
          method: "POST",
          headers: authorized,
        })
      ).status,
      200,
    );
    assert.equal(
      (await fetch(base + "/auth/me", { headers: authorized })).status,
      401,
    );
    report.durableSessionLifecycle = "PASS";
    report.status = "PASS";
  } catch (error) {
    report.status = "FAIL";
    report.errorType = error.name; // Never serialize connection strings or credentials.
    process.exitCode = 1;
  } finally {
    if (api) await api.stop();
    if (services)
      await Promise.all(
        Object.values(services).map((service) => service.stop()),
      );
    fs.writeFileSync(
      path.join(root, ".local/predeployment/release-image.json"),
      JSON.stringify(report, null, 2) + "\n",
    );
    console.log(JSON.stringify(report));
  }
})();
