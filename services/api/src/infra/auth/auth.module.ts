import { Global, Module } from '@nestjs/common';
import { AuthTokenService } from './auth-token.service';
import { SessionTokenService } from './session-token.service';

/**
 * Local session-token auth (`infra/auth`). `@Global` so the auth guard, the
 * realtime gateway and the identity module can inject `SessionTokenService` /
 * `AuthTokenService` without importing this module.
 */
@Global()
@Module({
  providers: [AuthTokenService, SessionTokenService],
  exports: [AuthTokenService, SessionTokenService],
})
export class AuthModule {}
