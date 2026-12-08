import { Controller, Post, Body, HttpCode } from '@nestjs/common';
import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';
import { EventDispatcher } from '../../infra/queue/event-dispatcher.service';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Principal } from '../../common/guards/auth.guard';
import { createDomainEvent } from '../../infra/events';
import { generateId } from '../../infra/db/id.helper';

const CanarySchema = z.object({ message: z.string().min(1).max(500) });
class CanaryDto extends createZodDto(CanarySchema) {}

@Controller('canary')
export class CanaryController {
  constructor(private eventDispatcher: EventDispatcher) {}

  @Post()
  @HttpCode(200)
  async canary(@Body() body: CanaryDto, @CurrentUser() user: Principal) {
    await this.eventDispatcher.emit(
      createDomainEvent('sample.test_event', 'canary', generateId(), user.userId, {
        message: body.message,
      }),
    );
    return { status: 'ok', message: body.message, userId: user.userId };
  }
}
