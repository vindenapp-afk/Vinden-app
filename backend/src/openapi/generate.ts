import { NestFactory } from '@nestjs/core';
import { buildOpenApiDocument } from './openapi-document';

// Values only for config validation at module load; preview mode connects to nothing.
const PREVIEW_ENV: Record<string, string> = {
  NODE_ENV: 'test',
  DATABASE_URL: 'postgresql://preview:preview@localhost:5432/preview',
  DIRECT_DATABASE_URL: 'postgresql://preview:preview@localhost:5432/preview',
  REDIS_CACHE_URL: 'redis://localhost:6379',
  REDIS_QUEUE_URL: 'redis://localhost:6380',
  S3_BUCKET: 'preview',
  OTEL_SDK_DISABLED: 'true',
};

/** Build the OpenAPI document of the real AppModule as stable, pretty JSON. */
export async function generateOpenApi(): Promise<string> {
  for (const [k, v] of Object.entries(PREVIEW_ENV)) process.env[k] ??= v;
  // Imported after the env is set: config validation runs at module load.
  const { AppModule } = await import('../app.module');
  const app = await NestFactory.create(AppModule, { preview: true, logger: false, abortOnError: false });
  app.setGlobalPrefix('api/v1');
  const doc = buildOpenApiDocument(app);
  await app.close();
  return `${JSON.stringify(sortKeys(doc), null, 2)}\n`;
}

function sortKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortKeys);
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.keys(value as object)
        .sort()
        .map((k) => [k, sortKeys((value as Record<string, unknown>)[k])]),
    );
  }
  return value;
}
