const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const root = path.resolve(__dirname, '../..');
const source = process.argv[2];
if (!source || !fs.statSync(source).isDirectory()) throw new Error('Supply the reference directory');
const files = [];
function walk(directory) {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const target = path.join(directory, entry.name);
    if (entry.isDirectory()) walk(target);
    else {
      const relative = path.relative(source, target).replaceAll('\\', '/');
      const asset = relative.startsWith('Hatch_09_');
      const item = { reference: relative, kind: asset ? 'asset' : 'frame', bytes: fs.statSync(target).size, visualStatus: 'NOT VERIFIED' };
      if (!asset) {
        const data = fs.readFileSync(target);
        item.sha256 = crypto.createHash('sha256').update(data).digest('hex');
        if (data.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10]))) {
          item.width = data.readUInt32BE(16); item.height = data.readUInt32BE(20);
        }
      }
      files.push(item);
    }
  }
}
walk(source);
const frames = files.filter((file) => file.kind === 'frame');
const report = { source, scope: 'Reference discovery only; inventory does not imply visual acceptance', frameFiles: frames.length, uniqueFrames: new Set(frames.map((frame) => frame.sha256)).size, assetFiles: files.length - frames.length, files };
fs.mkdirSync(path.join(root, '.local/inventories'), { recursive: true });
fs.writeFileSync(path.join(root, '.local/inventories/reference-inventory.json'), JSON.stringify(report, null, 2));
console.log(JSON.stringify({ frameFiles: report.frameFiles, uniqueFrames: report.uniqueFrames, assetFiles: report.assetFiles }));
