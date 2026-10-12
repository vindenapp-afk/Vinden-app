const fs = require("node:fs");
const path = require("node:path");
const { execFileSync, spawnSync } = require("node:child_process");
const root = path.resolve(__dirname, "../..");
const values = require("dotenv").parse(
  fs.readFileSync(path.join(root, "backend/.env")),
);
const image = "hatch-api:reliability-local";
const name = "hatch-release-check-" + Date.now();
let container;
const report = {
  image,
  measuredAt: new Date().toISOString(),
  scope:
    "Local release image boot/readiness in staging mode against development services; not production-provider acceptance",
};
function docker(args) {
  return execFileSync("docker", args, {
    cwd: root,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}
async function main() {
  try {
    const args = [
      "run",
      "--detach",
      "--name",
      name,
      "--env-file",
      "backend/.env",
      "--publish",
      "127.0.0.1::3000",
      "-e",
      "NODE_ENV=staging",
      "-e",
      "LOAD_TEST_AUTH_BYPASS=false",
      "-e",
      "PROCESS_ROLE=api",
      "-e",
      "OTEL_SDK_DISABLED=true",
    ];
    for (const key of [
      "DATABASE_URL",
      "DIRECT_DATABASE_URL",
      "REDIS_CACHE_URL",
      "REDIS_QUEUE_URL",
      "S3_ENDPOINT",
    ]) {
      if (values[key]) {
        const url = new URL(values[key]);
        url.hostname = "host.docker.internal";
        args.push("-e", key + "=" + url.toString());
      }
    }
    args.push(image);
    container = docker(args);
    report.imageId = docker(["image", "inspect", image, "--format", "{{.Id}}"]);
    const address = docker(["port", container, "3000/tcp"]).split("\n")[0];
    const started = Date.now();
    while (Date.now() - started < 30000) {
      try {
        const health = await fetch("http://" + address + "/api/v1/health", {
          signal: AbortSignal.timeout(1500),
        });
        const ready = await fetch("http://" + address + "/api/v1/ready", {
          signal: AbortSignal.timeout(1500),
        });
        if (health.ok && ready.ok) {
          report.healthStatus = health.status;
          report.readyStatus = ready.status;
          report.result = "passed";
          break;
        }
      } catch {
        /* wait for boot */
      }
      if (
        docker(["inspect", container, "--format", "{{.State.Running}}"]) !==
        "true"
      )
        break;
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
    if (report.result !== "passed") {
      report.result = "failed";
      process.exitCode = 1;
    }
  } catch {
    report.result = "failed";
    process.exitCode = 1;
  } finally {
    if (container) {
      try {
        const logs = spawnSync("docker", ["logs", container], {
          cwd: root,
          encoding: "utf8",
        });
        fs.writeFileSync(
          path.join(root, ".local/reliability/docker-runtime.log"),
          (logs.stdout || "") + (logs.stderr || ""),
        );
      } catch {
        /* retain status without leaking command arguments */
      }
      try {
        docker(["stop", "--timeout", "10", container]);
      } catch {
        /* may already have stopped */
      }
      try {
        docker(["rm", container]);
      } catch {
        /* retain report even if cleanup needs attention */
      }
    }
    fs.writeFileSync(
      path.join(root, ".local/reliability/docker-runtime-result.json"),
      JSON.stringify(report, null, 2),
    );
    console.log(JSON.stringify(report));
  }
}
const keepAlive = setInterval(() => {}, 1000);
main().finally(() => clearInterval(keepAlive));
