import { Module } from '@nestjs/common';
import Stripe from 'stripe';
import { HatchConfigService } from '../../lib/config/config.service';
import { BillingController } from './billing.controller';
import { BillingService, BILLING_STRIPE } from './billing.service';
@Module({
  controllers: [BillingController],
  providers: [
    BillingService,
    {
      provide: BILLING_STRIPE,
      inject: [HatchConfigService],
      useFactory: (config: HatchConfigService) => {
        const key = config.get('STRIPE_SECRET_KEY');
        return key ? new Stripe(key, { timeout: 10000, maxNetworkRetries: 1 }) : null;
      },
    },
  ],
})
export class BillingModule {}
