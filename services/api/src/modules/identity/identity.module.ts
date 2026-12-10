import { Module } from '@nestjs/common';
import { IdentityController } from './identity.controller';
import { IdentityService } from './identity.service';
import { LocalAuthService } from './local-auth.service';
import { GoogleAuthService } from './google-auth.service';
import { EmailAuthService } from './email-auth.service';

@Module({
  controllers: [IdentityController],
  providers: [IdentityService, LocalAuthService, GoogleAuthService, EmailAuthService],
  exports: [IdentityService],
})
export class IdentityModule {}
