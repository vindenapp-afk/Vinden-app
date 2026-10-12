import './tracing'; // OTel — must be first
import { NestFactory } from '@nestjs/core';
import { json } from 'express';
import helmet from 'helmet';
import { AppModule } from './app.module';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { ZodValidationPipe, cleanupOpenApiDoc } from 'nestjs-zod';
import { HttpExceptionFilter } from './common/filters/http-exception.filter';
import { Logger } from 'nestjs-pino';
import * as Sentry from '@sentry/node';
import { createServer } from 'http';
import { MetricsService } from './lib/metrics/metrics.service';

async function bootstrap() {
  if (process.env.SENTRY_DSN) {
    Sentry.init({ dsn: process.env.SENTRY_DSN, tracesSampleRate: 0.1 });
  }

  const app = await NestFactory.create(AppModule, { bufferLogs: true, rawBody: true });
  // Behind the ALB (one proxy hop), req.ip must come from X-Forwarded-For or
  // every unauthenticated request appears to originate from the ALB node and
  // shares a single rate-limit bucket (the interceptor falls back to IP for
  // requests with no principal, e.g. Clerk webhook deliveries).
  app.getHttpAdapter().getInstance().set('trust proxy', 1);
  app.use(helmet());
  app.use(
    json({
      // 1 MB cap — uploads go direct-to-S3 via presigned PUT, so no legitimate
      // JSON body comes close (Clerk webhooks included).
      limit: '1mb',
      verify: (req: import('http').IncomingMessage & { rawBody?: Buffer }, _res, buf) => {
        req.rawBody = buf;
      },
    }),
  );
  const logger = app.get(Logger);
  app.useLogger(logger);
  app.setGlobalPrefix('api/v1');

  // CORS: explicit allowlist when CORS_ORIGINS is set; otherwise open in dev,
  // disabled in production (the native app never sends an Origin header, so
  // production works without CORS unless a web client is added). The config
  // schema refuses '*' entries in production at boot.
  const corsOrigins = process.env.CORS_ORIGINS?.split(',')
    .map((o) => o.trim())
    .filter(Boolean);
  // Cross-origin browsers can only read headers that are explicitly exposed.
  const exposedHeaders = [
    'X-Session-Token',
    'X-Request-Id',
    'Retry-After',
    'X-RateLimit-Remaining',
  ];
  if (corsOrigins?.length) {
    app.enableCors({ origin: corsOrigins, exposedHeaders });
  } else if (process.env.NODE_ENV !== 'production') {
    app.enableCors({ exposedHeaders });
  }

  // Rolling deploys send SIGTERM (ECS stopTimeout: 30). Without this, Nest
  // lifecycle hooks (BullMQ worker close, Prisma disconnect, socket cleanup)
  // never fire and in-flight jobs are killed instead of drained.
  app.enableShutdownHooks();

  // Zod Validation Pipe
  app.useGlobalPipes(new ZodValidationPipe());

  // Exception filter
  app.useGlobalFilters(new HttpExceptionFilter());

  // Swagger integration — the full route/schema map is reconnaissance gold, so
  // it is off in production unless ENABLE_API_DOCS=true is set deliberately.
  const docsFlag = process.env.ENABLE_API_DOCS?.trim().toLowerCase();
  const docsEnabled =
    docsFlag !== undefined && docsFlag !== ''
      ? ['1', 'true', 'yes', 'on'].includes(docsFlag)
      : process.env.NODE_ENV !== 'production';
  if (docsEnabled) {
    const config = new DocumentBuilder()
      .setTitle('Hatch API')
      .setDescription('Hatch professional networking platform API')
      .setVersion('1.0')
      .addBearerAuth()
      .build();
    let document = SwaggerModule.createDocument(app, config);
    document = cleanupOpenApiDoc(document);
    SwaggerModule.setup('api/docs', app, document);
  }

  const port = process.env.PORT || 3000;
  await app.listen(port);
  logger.log(`🚀 Hatch API running on port ${port}`, 'Bootstrap');

  // Stage 10 (WS2.1): Prometheus scrape endpoint on its OWN port — a bare
  // http server, deliberately outside Nest routing/guards/prefix so it can
  // never leak onto the public API surface (the ALB only targets PORT).
  const metrics = app.get(MetricsService);
  const metricsPort = Number(process.env.METRICS_PORT || 9464);
  createServer((req, res) => {
    if (req.url === '/metrics') {
      metrics.metricsText().then(
        (body) => {
          res.setHeader('Content-Type', metrics.contentType);
          res.end(body);
        },
        () => {
          res.statusCode = 500;
          res.end();
        },
      );
    } else {
      res.statusCode = 404;
      res.end();
    }
  }).listen(metricsPort, () => {
    logger.log(`📈 Metrics listening on :${metricsPort}/metrics`, 'Bootstrap');
  });
}
bootstrap();
