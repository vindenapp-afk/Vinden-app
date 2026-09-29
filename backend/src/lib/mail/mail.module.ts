import { Global, Module } from '@nestjs/common';
import { MailerService } from './mailer.service';

/** @Global so any module can inject MailerService without re-importing this one. */
@Global()
@Module({
  providers: [MailerService],
  exports: [MailerService],
})
export class MailModule {}
