// Static inventory only: does not read environment files, execute services or touch data.
const fs = require("node:fs");
const path = require("node:path");
const root = path.resolve(__dirname, "../..");
function files(relative) {
  const result = [];
  function visit(dir) {
    for (const entry of fs.readdirSync(path.join(root, dir), {
      withFileTypes: true,
    })) {
      const name = `${dir}/${entry.name}`;
      if (entry.isDirectory()) visit(name);
      else result.push(name);
    }
  }
  visit(relative);
  return result.sort();
}
const publicNames = new Set(["index", "account-verified", "verify-otp"]);
const routes = files("mobile/app")
  .filter((f) => f.endsWith(".tsx") && !f.endsWith("/_layout.tsx"))
  .map((file) => {
    const name = file.slice("mobile/app/".length, -4);
    const route =
      "/" +
      name
        .split("/")
        .filter((p) => !p.startsWith("(") && p !== "index")
        .join("/");
    return {
      file,
      route: route || "/",
      access: name.startsWith("dev/")
        ? "development-only"
        : name.startsWith("(auth)/") || publicNames.has(name)
          ? "public"
          : "authenticated; domain permissions require verification",
    };
  });
const backend = files("backend/src/modules");
const inventory = {
  description:
    "Static source inventory; route presence is not proof of working behavior or permissions.",
  mobileRoutes: routes,
  backendControllers: backend.filter((f) => f.endsWith(".controller.ts")),
  backendIntegrationSuites: files("backend/test/integration").filter((f) =>
    f.endsWith(".test.ts"),
  ),
  backendUnitSuites: [...files("backend/src"), ...files("backend/test")].filter(
    (f) => f.endsWith(".spec.ts"),
  ),
  frontendTests: files("frontend/src").filter((f) =>
    /\.(test|spec)\.[jt]sx?$/.test(f),
  ),
  aiTests: files("backend/ai-service/tests").filter((f) =>
    /\/test_[^/]+\.py$/.test(f),
  ),
  migrations: files("backend/prisma/migrations").filter((f) =>
    f.endsWith("/migration.sql"),
  ),
  workflows: files(".github/workflows"),
};
fs.mkdirSync(path.join(root, ".local/inventories"), { recursive: true });
fs.writeFileSync(
  path.join(root, ".local/inventories/capability-inventory.json"),
  JSON.stringify(inventory, null, 2) + "\n",
);
console.log(
  JSON.stringify(
    Object.fromEntries(
      Object.entries(inventory)
        .filter(([, v]) => Array.isArray(v))
        .map(([k, v]) => [k, v.length]),
    ),
    null,
    2,
  ),
);
