/**
 * Write the OpenAPI document without a database, Redis or network:
 *   npx ts-node scripts/api/export-openapi.ts            # writes docs/api/openapi.json
 *   npx ts-node scripts/api/export-openapi.ts --stdout
 *
 * Nest "preview" mode builds the module graph and route metadata without
 * instantiating providers, so nothing connects anywhere.
 */
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { generateOpenApi } from '../../src/openapi/generate';

const OUT = resolve(__dirname, '..', '..', '..', '..', 'docs', 'api', 'openapi.json');

generateOpenApi()
  .then((json) => {
    if (process.argv.includes('--stdout')) {
      process.stdout.write(json);
      return;
    }
    mkdirSync(dirname(OUT), { recursive: true });
    writeFileSync(OUT, json);
    console.log(`wrote ${OUT}`);
  })
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
