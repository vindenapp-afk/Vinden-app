import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

// docs/api/routes.md is generated from the controllers; regenerate with
// `node backend/scripts/api/routes.mjs` when this fails.
describe('API route inventory', () => {
  it('is up to date with the controllers', () => {
    const script = join(__dirname, 'routes.mjs');
    expect(() => execFileSync(process.execPath, [script, '--check'], { stdio: 'pipe' })).not.toThrow();
  });
});
