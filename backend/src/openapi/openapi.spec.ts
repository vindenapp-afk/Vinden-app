import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { generateOpenApi } from './generate';

// docs/api/openapi.json is the published contract for the web and mobile
// clients. It must match what the code serves: when this fails, run
// `npm run openapi:export` and review the diff (a removed or changed operation
// is a breaking change for clients).
describe('OpenAPI contract', () => {
  jest.setTimeout(120_000);

  it('docs/api/openapi.json matches the code', async () => {
    const committed = readFileSync(resolve(__dirname, '../../../docs/api/openapi.json'), 'utf8').replace(/\r\n/g, '\n');
    expect(await generateOpenApi()).toEqual(committed);
  });
});
