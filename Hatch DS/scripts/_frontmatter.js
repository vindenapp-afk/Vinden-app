/** Minimal frontmatter reader shared by gen-index / validate-specs. */
const fs = require('fs');

function parseFrontmatter(file) {
  const raw = fs.readFileSync(file, 'utf8');
  const m = raw.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  if (!m) return { data: {}, body: raw };
  const data = {};
  let currentKey = null;
  for (const line of m[1].split('\n')) {
    if (/^\s*#/.test(line) || line.trim() === '') continue;
    const block = line.match(/^\s+-\s+(.+)$/); // block list item
    if (block && currentKey) {
      const val = block[1].replace(/\s+#.*$/, '').trim(); // strip trailing comment
      (data[currentKey] = data[currentKey] || []).push(val);
      continue;
    }
    const kv = line.match(/^([A-Za-z0-9_]+):\s*(.*)$/);
    if (!kv) continue;
    const [, key, rest] = kv;
    currentKey = key;
    const v = rest.trim();
    if (v === '') { data[key] = []; }               // block list follows
    else if (v.startsWith('[')) {                    // inline array
      data[key] = v.replace(/^\[|\]$/g, '').split(',').map((s) => s.trim()).filter(Boolean);
    } else { data[key] = v.replace(/^["']|["']$/g, ''); }
  }
  // first descriptive sentence from the body (after the H1)
  const bodyLines = m[2].split('\n').map((l) => l.trim());
  const h1 = bodyLines.findIndex((l) => l.startsWith('# '));
  let desc = '';
  for (let i = h1 + 1; i < bodyLines.length; i++) {
    if (bodyLines[i]) { desc = bodyLines[i]; break; }
  }
  data._desc = desc.split('. ')[0].replace(/\.$/, '');
  return { data, body: m[2] };
}

module.exports = { parseFrontmatter };
