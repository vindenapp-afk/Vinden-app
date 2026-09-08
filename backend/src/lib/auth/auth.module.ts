import { Global, Module } from '@nestjs/common';
import { AuthTokenService } from './auth-token.service';

/**
 * Local session-token auth (`lib/auth`). `@Global` so `ClerkService` and the
 * identity module can inject `AuthTokenService` without importing this module.
 */
@Global()
@Module({
  providers: [AuthTokenService],
  exports: [AuthTokenService],
})
export class AuthModule {}
