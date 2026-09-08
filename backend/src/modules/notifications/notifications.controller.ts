import { Controller, Get, Put, Body, Query } from '@nestjs/common';
import { NotificationsService } from './notifications.service';
import { GetNotificationsQueryDto, MarkReadBodyDto } from './schemas/notification.schema';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Principal } from '../../common/guards/auth.guard';
import { NotificationCategory } from '@prisma/client';

@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notificationsService: NotificationsService) {}

  @Get()
  async getNotifications(
    @Query() query: GetNotificationsQueryDto,
    @CurrentUser() user: Principal,
  ) {
    return this.notificationsService.getNotifications(
      user.userId,
      query.category as NotificationCategory | undefined,
      query.datePreset,
      query.cursor,
    );
  }

  @Get('unread-counts')
  async getUnreadCounts(@CurrentUser() user: Principal) {
    return this.notificationsService.getUnreadCounts(user.userId);
  }

  @Put('mark-read')
  async markRead(
    @Body() body: MarkReadBodyDto,
    @CurrentUser() user: Principal,
  ) {
    return this.notificationsService.markRead(user.userId, body.notificationIds);
  }
}
