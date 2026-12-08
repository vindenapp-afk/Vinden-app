import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { requestRedaction } from './common/logging/request-redaction';
import { ConfigModule } from './infra/config/config.module';
import { HealthModule } from './modules/health/health.module';
import { DbModule } from './infra/db/db.module';
import { RedisModule } from './infra/redis/redis.module';
import { QueueModule } from './infra/queue/queue.module';
import { StorageModule } from './infra/storage/storage.module';
import { AuthModule } from './infra/auth';
import { MailModule } from './infra/mail';
import { CanaryModule } from './modules/canary/canary.module';
import { IdentityModule } from './modules/identity/identity.module';
import { MediaModule } from './modules/media/media.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { RealtimeModule } from './modules/realtime/realtime.module';
import { RealtimeEmitterModule } from './infra/realtime';
import { OnboardingModule } from './modules/onboarding';
import { ProfileModule } from './modules/profile';
import { SettingsModule } from './modules/settings';
import { ContentModule } from './modules/content';
import { SearchModule } from './modules/search';
import { CommunitiesModule } from './modules/communities';
import { SchedulerModule } from './modules/scheduler';
import { JobsModule } from './modules/jobs';
import { CompanyModule } from './modules/company';
import { WorksModule } from './modules/works';
import { VerificationModule } from './modules/verification';
import { GithubModule } from './modules/github';
import { AssessmentModule } from './modules/assessment';
import { LoggerModule } from 'nestjs-pino';
import { RequestIdMiddleware, requestContext } from './common/middleware/request-id.middleware';
import { APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { SessionAuthGuard } from './common/guards/auth.guard';
import { OnboardingGuard } from './common/guards/onboarding.guard';
import { IdempotencyInterceptor } from './common/interceptors/idempotency.interceptor';
import { RateLimitInterceptor } from './common/interceptors/rate-limit.interceptor';
import { MetricsInterceptor } from './common/interceptors/metrics.interceptor';
import { MetricsModule } from './infra/metrics';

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
    SettingsModule,
    ContentModule,
    SearchModule,
    CommunitiesModule,
    SchedulerModule,
    JobsModule,
    CompanyModule,
    WorksModule,
    VerificationModule,
    GithubModule,
    AssessmentModule,
  ],
  providers: [
    // Guard order matters: SessionAuthGuard runs first, OnboardingGuard second
    {
      provide: APP_GUARD,
      useClass: SessionAuthGuard,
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
