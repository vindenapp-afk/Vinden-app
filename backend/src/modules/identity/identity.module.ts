import { Module } from '@nestjs/common';
import { IdentityController } from './identity.controller';
import { IdentityService } from './identity.service';
import { LocalAuthService } from './local-auth.service';

@Module({
  controllers: [IdentityController],
  providers: [IdentityService, LocalAuthService],
  exports: [IdentityService],
})
export class IdentityModule {}
