// Coverage inventory, not a claim that a listed control has been tested.
const fs = require('node:fs');
const path = require('node:path');
const { parse } = require('@babel/parser');
const root = path.resolve(__dirname, '../..');
const files = [];
function walk(dir) {
  for (const entry of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
    const file = dir + '/' + entry.name;
    if (entry.isDirectory()) walk(file);
    else if (file.endsWith('.tsx')) files.push(file);
  }
}
walk('apps/mobile/app'); walk('apps/mobile/src');
const controls = [], forms = [], unavailable = [], parseErrors = [];
for (const file of files) {
  const source = fs.readFileSync(path.join(root, file), 'utf8');
  let ast;
  try { ast = parse(source, { sourceType: 'module', plugins: ['typescript', 'jsx'] }); }
  catch (error) { parseErrors.push({ file, message: error.message }); continue; }
  function visit(node) {
    if (!node || typeof node !== 'object') return;
    if (node.type === 'JSXOpeningElement') {
      const name = source.slice(node.name.start, node.name.end);
      const props = Object.fromEntries(node.attributes.filter(a => a.type === 'JSXAttribute').map(a => [a.name.name, a.value ? source.slice(a.value.start, a.value.end) : 'true']));
      const binding = props.onPress || props.onLongPress || props.href || props.onChoose || props.onSelect || props.onSubmit;
      const item = { file, line: node.loc.start.line, component: name, label: props.accessibilityLabel || props.label || props.title || null, binding: binding || null, disabled: props.disabled || null, verification: 'NOT YET VERIFIED' };
      if (binding || /^(Pressable|Button|IconButton|Pill|GlyphButton|Link|Switch|Choice|Chip)$/.test(name)) controls.push(item);
      if (/TextInput|TextField|TextArea|FormField|PillField/.test(name)) forms.push({ ...item, binding: props.onChangeText || props.onChange || null, maxLength: props.maxLength || null });
    }
    for (const [key, value] of Object.entries(node)) {
      if (['loc', 'start', 'end', 'extra', 'comments', 'tokens'].includes(key)) continue;
      if (Array.isArray(value)) value.forEach(visit);
      else if (value && typeof value === 'object') visit(value);
    }
  }
  visit(ast);
  source.split('\n').forEach((line, index) => { if (/not available yet|not implemented|coming soon|Coming soon|not supported/.test(line)) unavailable.push({ file, line: index + 1, text: line.trim() }); });
}
const output = path.join(root, '.local/reliability/application-qa'); fs.mkdirSync(output, { recursive: true });
fs.writeFileSync(path.join(output, 'control-inventory.json'), JSON.stringify({ scope: 'Static JSX inventory; bindings and routes do not prove working user behavior', sourceFiles: files.length, controls, forms, unavailable, parseErrors }, null, 2));
console.log(JSON.stringify({ sourceFiles: files.length, controls: controls.length, fields: forms.length, unavailable: unavailable.length, parseErrors: parseErrors.length }));
if (parseErrors.length) process.exitCode = 1;
