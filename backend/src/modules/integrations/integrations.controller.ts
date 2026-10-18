import { Body, Controller, Delete, Get, Param, Post } from '@nestjs/common';
import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Principal } from '../../common/guards/auth.guard';
import { IntegrationsService } from './integrations.service';
class CompleteIntegrationDto extends createZodDto(
  z
    .object({ state: z.string().regex(/^[A-Za-z0-9_-]{43}$/), code: z.string().min(1).max(4096) })
    .strict(),
) {}
@Controller('integrations')
export class IntegrationsController {
  constructor(private readonly integrations: IntegrationsService) {}
  @Get() list(@CurrentUser() user: Principal) {
    return this.integrations.list(user.userId);
  }
  @Post('complete') complete(@CurrentUser() user: Principal, @Body() body: CompleteIntegrationDto) {
    return this.integrations.complete(user.userId, body.state, body.code);
  }
  @Post(':provider/connect') start(
    @CurrentUser() user: Principal,
    @Param('provider') provider: string,
  ) {
    return this.integrations.start(user.userId, provider);
  }
  @Delete(':provider') disconnect(
    @CurrentUser() user: Principal,
    @Param('provider') provider: string,
  ) {
    return this.integrations.disconnect(user.userId, provider);
  }
}
