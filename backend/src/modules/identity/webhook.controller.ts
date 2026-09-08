import {
  Controller,
  Post,
  Headers,
  Req,
  HttpCode,
  RawBodyRequest,
} from '@nestjs/common';
import { Public } from '../../common/decorators/public.decorator';
import { WebhookService } from './webhook.service';
import { Request } from 'express';

/**
 * Handles incoming Clerk webhooks at POST /api/v1/webhooks/clerk.
 * No auth guard — verification is via Svix signature.
 */
@Controller('webhooks')
export class WebhookController {
  constructor(private webhookService: WebhookService) {}

  @Post('clerk')
  @Public()
  @HttpCode(200)
  async handleClerkWebhook(
    @Headers('svix-id') svixId: string,
    @Headers('svix-timestamp') svixTimestamp: string,
    @Headers('svix-signature') svixSignature: string,
    @Req() req: RawBodyRequest<Request>,
  ) {
    // Svix verification requires the raw body (not parsed JSON)
    const rawBody = req.rawBody ?? req.body;

    return this.webhookService.handleWebhook(rawBody, {
      'svix-id': svixId,
      'svix-timestamp': svixTimestamp,
      'svix-signature': svixSignature,
    });
  }
}
