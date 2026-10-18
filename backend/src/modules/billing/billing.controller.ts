import { Controller, Get, Headers, HttpCode, Post, RawBodyRequest, Req } from '@nestjs/common';
import type { Request } from 'express';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Public } from '../../common/decorators/public.decorator';
import { Principal } from '../../common/guards/auth.guard';
import { BillingService } from './billing.service';

@Controller('billing')
export class BillingController {
  constructor(private readonly billing: BillingService) {}
  @Get() summary(@CurrentUser() user: Principal) {
    return this.billing.summary(user.userId);
  }
  @Post('checkout') checkout(
    @CurrentUser() user: Principal,
    @Headers('idempotency-key') key?: string,
  ) {
    return this.billing.checkout(user.userId, key);
  }
  @Post('portal') portal(@CurrentUser() user: Principal) {
    return this.billing.portal(user.userId);
  }
  @Public()
  @Post('webhook')
  @HttpCode(200)
  webhook(
    @Req() request: RawBodyRequest<Request>,
    @Headers('stripe-signature') signature?: string,
  ) {
    return this.billing.webhook(request.rawBody, signature);
  }
}
