const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const { createHash } = require("node:crypto");
const root = path.resolve(__dirname, "../..");
const evidence = path.join(root, ".local/reliability");
const revision = execFileSync(
  "git",
  ["rev-parse", "--verify", process.argv[2] || "HEAD"],
  { cwd: root, encoding: "utf8" },
).trim();
const previous = path.join(evidence, "previous-" + revision.slice(0, 12));
fs.mkdirSync(previous, { recursive: true });
const archive = path.join(
  evidence,
  "previous-" + revision.slice(0, 12) + ".tar",
);
execFileSync(
  "git",
  ["archive", "--format=tar", "--output=" + archive, revision, "backend"],
  { cwd: root },
);
execFileSync("tar", ["-xf", archive, "-C", previous], { cwd: root });
execFileSync(
  process.execPath,
  [
    path.join(root, "node_modules/typescript/bin/tsc"),
    "-p",
    path.join(previous, "backend/tsconfig.build.json"),
  ],
  { cwd: root, stdio: "inherit" },
);
function digest(directory) {
  const hash = createHash("sha256");
  function visit(folder) {
    for (const entry of fs
      .readdirSync(folder, { withFileTypes: true })
      .sort((a, b) => a.name.localeCompare(b.name))) {
      const file = path.join(folder, entry.name);
      if (entry.isDirectory()) visit(file);
      else if (!file.endsWith(".tsbuildinfo")) {
        hash.update(path.relative(directory, file));
        hash.update(fs.readFileSync(file));
      }
    }
  }
  visit(directory);
  return hash.digest("hex");
}
const artifact = {
  revision,
  previousDirectory: path.join(previous, "backend"),
  previousDigest: digest(path.join(previous, "backend/dist")),
  candidateDigest: digest(path.join(root, "backend/dist")),
  scope:
    "Local application compatibility drill against additive migrations; not a provider deployment rollback",
};
artifact.candidateDirectory = path.join(
  evidence,
  "candidate-" + artifact.candidateDigest.slice(0, 12),
);
fs.mkdirSync(artifact.candidateDirectory, { recursive: true });
fs.cpSync(
  path.join(root, "backend/dist"),
  path.join(artifact.candidateDirectory, "dist"),
  { recursive: true },
);
if (artifact.previousDigest === artifact.candidateDigest)
  throw new Error(
    "Previous and candidate artifacts are identical; choose a different revision.",
  );
fs.writeFileSync(
  path.join(evidence, "rollback-artifacts.json"),
  JSON.stringify(artifact, null, 2),
);
console.log(
  JSON.stringify({
    revision,
    previousDigest: artifact.previousDigest,
    candidateDigest: artifact.candidateDigest,
  }),
);
