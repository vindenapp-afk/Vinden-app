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
const routes = files("apps/mobile/app")
  .filter((f) => f.endsWith(".tsx") && !f.endsWith("/_layout.tsx"))
  .map((file) => {
    const name = file.slice("apps/mobile/app/".length, -4);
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
const backend = files("services/api/src/modules");
const inventory = {
  description:
    "Static source inventory; route presence is not proof of working behavior or permissions. " +
    "There are no automated test suites at the moment (removed 25 Oct 2026, tags tests-archive-2026-10-25 " +
    "and tests-archive-load-2026-10-25), so this inventory no longer counts them.",
  mobileRoutes: routes,
  backendControllers: backend.filter((f) => f.endsWith(".controller.ts")),
  migrations: files("services/api/prisma/migrations").filter((f) =>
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
