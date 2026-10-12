// Validate authored local Markdown links/anchors; never fetch external URLs.
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../..');
const skipped = new Set(['node_modules', '.git', '.local', '.agents', '.codex', 'dist', 'build', '.expo', '.venv', '__pycache__', '.pytest_cache', 'coverage', 'android', 'ios', 'test-results', 'playwright-report']);
function files(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (skipped.has(entry.name) || entry.isSymbolicLink()) return [];
    const target = path.join(dir, entry.name);
    return entry.isDirectory() ? files(target) : entry.name.endsWith('.md') ? [target] : [];
  });
}
function unfenced(text) {
  let fence = null;
  return text.split(/\r?\n/).map((line) => {
    const match = /^\s*(`{3,}|~{3,})/.exec(line);
    if (match) {
      if (!fence) fence = match[1];
      else if (match[1][0] === fence[0] && match[1].length >= fence.length) fence = null;
      return '';
    }
    return fence ? '' : line;
  }).join('\n');
}
const slug = (title) => title.toLowerCase().replace(/<[^>]+>/g, '').replace(/[^\p{L}\p{N}\s_-]/gu, '').trim().replace(/\s/g, '-');
const cache = new Map();
function anchors(file) {
  if (cache.has(file)) return cache.get(file);
  const text = unfenced(fs.readFileSync(file, 'utf8'));
  const values = new Set([...text.matchAll(/\bid=["']([^"']+)["']/g)].map((m) => m[1]));
  const seen = new Map();
  for (const match of text.matchAll(/^#{1,6}\s+(.+)$/gm)) {
    const base = slug(match[1]);
    const n = seen.get(base) || 0;
    values.add(n ? `${base}-${n}` : base);
    seen.set(base, n + 1);
  }
  cache.set(file, values);
  return values;
}
let checked = 0;
const errors = [];
const documents = files(root);
for (const file of documents) {
  const text = unfenced(fs.readFileSync(file, 'utf8'));
  for (const match of text.matchAll(/!?\[[^\]]*\]\(([^)]+)\)/g)) {
    let link = match[1].trim().replace(/^<|>$/g, '').split(/\s+["']/)[0];
    if (/^(?:[a-z][a-z\d+.-]*:|\/\/)/i.test(link)) continue;
    checked++;
    try { link = decodeURIComponent(link); } catch { errors.push(`${path.relative(root, file)}: malformed link ${link}`); continue; }
    const [filename, fragment] = link.split('#');
    const target = filename ? path.resolve(path.dirname(file), filename) : file;
    if (!fs.existsSync(target)) errors.push(`${path.relative(root, file)}: missing ${link}`);
    else if (fragment && target.endsWith('.md') && !anchors(target).has(fragment)) errors.push(`${path.relative(root, file)}: missing anchor ${link}`);
  }
}
if (errors.length) { console.error(errors.join('\n')); process.exitCode = 1; }
else console.log(`${documents.length} authored Markdown files; ${checked} local links and anchors passed. External URLs and fenced code are not fetched or validated.`);
