import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

// docs/architecture/generated/module-map.md is generated from the code; this
// keeps the committed copy honest (regenerate with the script when it fails).
describe('architecture module map', () => {
  it('is up to date with the code', () => {
    const script = join(__dirname, 'module-graph.mjs');
    expect(() => execFileSync(process.execPath, [script, '--check'], { stdio: 'pipe' })).not.toThrow();
  });
});
