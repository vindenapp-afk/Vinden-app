import { Module } from '@nestjs/common';
import { IdentityController } from './identity.controller';
import { IdentityService } from './identity.service';
import { LocalAuthService } from './local-auth.service';
import { WebhookController } from './webhook.controller';
import { WebhookService } from './webhook.service';

@Module({
  controllers: [IdentityController, WebhookController],
  providers: [IdentityService, LocalAuthService, WebhookService],
  exports: [IdentityService],
})
export class IdentityModule {}
