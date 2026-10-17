import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { requestRedaction } from './common/logging/request-redaction';
import { ConfigModule } from './lib/config/config.module';
import { IntegrationsModule } from './modules/integrations';
import { BillingModule } from './modules/billing';
import { HealthModule } from './modules/health/health.module';
import { DbModule } from './lib/db/db.module';
import { RedisModule } from './lib/redis/redis.module';
import { QueueModule } from './lib/queue/queue.module';
import { StorageModule } from './lib/storage/storage.module';
import { ClerkModule } from './lib/clerk/clerk.module';
import { AuthModule } from './lib/auth';
import { MailModule } from './lib/mail';
import { CanaryModule } from './modules/canary/canary.module';
import { IdentityModule } from './modules/identity/identity.module';
import { MediaModule } from './modules/media/media.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { RealtimeModule } from './modules/realtime/realtime.module';
import { RealtimeEmitterModule } from './modules/realtime/realtime-emitter.module';
import { OnboardingModule } from './modules/onboarding';
import { ProfileModule } from './modules/profile';
import { ConnectionsModule } from './modules/connections';
import { SettingsModule } from './modules/settings';
import { ContentModule } from './modules/content';
import { FeedModule } from './modules/feed';
import { SearchModule } from './modules/search';
import { MessagingModule } from './modules/messaging';
import { CommunitiesModule } from './modules/communities';
import { EventsModule } from './modules/events';
import { JobsModule } from './modules/jobs';
import { CompanyModule } from './modules/company';
import { WorksModule } from './modules/works';
import { VerificationModule } from './modules/verification';
import { LoggerModule } from 'nestjs-pino';
import { RequestIdMiddleware, requestContext } from './common/middleware/request-id.middleware';
import { APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { ClerkAuthGuard } from './common/guards/auth.guard';
import { OnboardingGuard } from './common/guards/onboarding.guard';
import { IdempotencyInterceptor } from './common/interceptors/idempotency.interceptor';
import { RateLimitInterceptor } from './common/interceptors/rate-limit.interceptor';
import { MetricsInterceptor } from './common/interceptors/metrics.interceptor';
import { MetricsModule } from './lib/metrics';

@Module({
  imports: [
    ConfigModule,
    LoggerModule.forRoot({
      pinoHttp: {
        redact: requestRedaction,
        genReqId: (req) => req['id'] || 'unknown',
        customProps: () => {
          const store = requestContext.getStore();
          return {
            request_id: store?.requestId,
          };
        },
        transport:
          process.env.NODE_ENV !== 'production'
            ? { target: 'pino-pretty', options: { singleLine: true } }
            : undefined,
      },
    }),
    HealthModule,
    DbModule,
    RedisModule,
    MetricsModule,
    QueueModule,
    StorageModule,
    ClerkModule,
    AuthModule,
    MailModule,
    CanaryModule,
    IdentityModule,
    MediaModule,
    NotificationsModule,
    RealtimeEmitterModule,
    RealtimeModule,
    OnboardingModule,
    ProfileModule,
    ConnectionsModule,
    SettingsModule,
    BillingModule,
    IntegrationsModule,
    ContentModule,
    FeedModule,
    SearchModule,
    MessagingModule,
    CommunitiesModule,
    EventsModule,
    JobsModule,
    CompanyModule,
    WorksModule,
    VerificationModule,
  ],
  providers: [
    // Guard order matters: ClerkAuthGuard runs first, OnboardingGuard second
    {
      provide: APP_GUARD,
      useClass: ClerkAuthGuard,
    },
    {
      provide: APP_GUARD,
      useClass: OnboardingGuard,
    },
    // Global interceptors: idempotency + rate limiting for all mutation routes
    {
      provide: APP_INTERCEPTOR,
      useClass: RateLimitInterceptor,
    },
    {
      provide: APP_INTERCEPTOR,
      useClass: IdempotencyInterceptor,
    },
    // Stage 10: RED metrics per route class (records timing/status only —
    // runs regardless of the interceptors above short-circuiting).
    {
      provide: APP_INTERCEPTOR,
      useClass: MetricsInterceptor,
    },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(RequestIdMiddleware).forRoutes('*');
  }
}
