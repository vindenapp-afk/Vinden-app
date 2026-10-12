// Read-only source/test evidence collection. Never reads environment values.
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");
const root = path.resolve(__dirname, "../..");
const evidence = path.join(root, ".local/predeployment");
function walk(directory) {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const file = path.join(directory, entry.name);
    return entry.isDirectory() ? walk(file) : [file];
  });
}
function read(file) {
  const bytes = fs.readFileSync(file);
  return bytes[0] === 255 && bytes[1] === 254
    ? bytes.toString("utf16le").replace(/^\uFEFF/, "")
    : bytes.toString("utf8").replace(/^\uFEFF/, "");
}
function decorator(node, names) {
  for (const item of ts.getDecorators(node) || []) {
    const call = item.expression;
    if (
      ts.isCallExpression(call) &&
      names.includes(call.expression.getText())
    ) {
      return {
        name: call.expression.getText(),
        route: call.arguments[0]?.text || "",
      };
    }
  }
}
const endpoints = [];
for (const file of walk(path.join(root, "backend/src/modules")).filter((f) =>
  f.endsWith(".controller.ts"),
)) {
  const ast = ts.createSourceFile(
    file,
    read(file),
    ts.ScriptTarget.Latest,
    true,
  );
  for (const item of ast.statements.filter(ts.isClassDeclaration)) {
    const controller = decorator(item, ["Controller"]);
    if (!controller) continue;
    for (const method of item.members.filter(ts.isMethodDeclaration)) {
      const route = decorator(method, [
        "Get",
        "Post",
        "Put",
        "Patch",
        "Delete",
        "Head",
        "Options",
      ]);
      if (!route) continue;
      const url = ["/api/v1", controller.route, route.route]
        .filter(Boolean)
        .join("/")
        .replace(/\/+/g, "/");
      endpoints.push({
        method: route.name.toUpperCase(),
        path: url,
        file: path.relative(root, file).replaceAll("\\", "/"),
      });
    }
  }
}
const log = [
  "integration-session-deletion-final.log",
  "session-logout-retest.log",
  "purge-auth-retest.log",
]
  .map((name) => path.join(evidence, name))
  .filter((file) => fs.existsSync(file))
  .map(read)
  .join("\n");
const observed = [
  ...log.matchAll(/"method":"([A-Z]+)","url":"([^"?]+)(?:\?[^" ]*)?"/g),
];
for (const endpoint of endpoints) {
  const pattern = new RegExp(
    "^" +
      endpoint.path
        .split("/")
        .map((part) =>
          part.startsWith(":")
            ? "[^/]+"
            : part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
        )
        .join("/") +
      "$",
  );
  endpoint.observedInIntegrationLog = observed.some(
    (match) => match[1] === endpoint.method && pattern.test(match[2]),
  );
}
const testResults = {};
for (const name of [
  "backend-unit-session-deletion-final",
  "integration-session-deletion-final",
  "backend-unit-final-acceptance",
  "integration-acceptance",
  "integration-serial-acceptance",
  "integration-release-final",
  "integration-recovery-retry",
  "journey-teardown-final",
  "settings-security-final",
]) {
  const file = path.join(evidence, name + ".json");
  if (!fs.existsSync(file)) continue;
  const result = JSON.parse(read(file));
  testResults[name] = {
    passed: result.numPassedTests,
    failed: result.numFailedTests,
    skipped: result.numPendingTests,
    passedSuites: result.numPassedTestSuites,
    failedSuites: result.numFailedTestSuites,
  };
}
const config = read(path.join(root, "backend/src/lib/config/config.schema.ts"));
const environmentNames = [
  ...new Set(
    [...config.matchAll(/^\s+([A-Z][A-Z0-9_]+):/gm)].map((match) => match[1]),
  ),
].sort();
const result = {
  scope:
    "Static HTTP handler inventory and observed requests; observation is NOT proof of business correctness or complete endpoint testing.",
  generatedAt: new Date().toISOString(),
  endpointCount: endpoints.length,
  observedEndpointCount: endpoints.filter(
    (endpoint) => endpoint.observedInIntegrationLog,
  ).length,
  unobservedEndpointCount: endpoints.filter(
    (endpoint) => !endpoint.observedInIntegrationLog,
  ).length,
  environmentNames,
  testResults,
  endpoints,
};
const destinationDir = path.join(root, ".local/inventories");
fs.mkdirSync(destinationDir, { recursive: true });
const destination = path.join(destinationDir, "predeployment-evidence.json");
fs.writeFileSync(destination, JSON.stringify(result, null, 2) + "\n");
console.log(
  JSON.stringify(
    {
      endpointCount: result.endpointCount,
      observed: result.observedEndpointCount,
      unobserved: result.unobservedEndpointCount,
      testResults,
    },
    null,
    2,
  ),
);
