import { Controller, Get, Put, Post, Delete, Body, Param } from '@nestjs/common';
import { SettingsService } from './settings.service';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Principal } from '../../common/guards/auth.guard';
import { AllowPendingDeletion } from '../../common/decorators/allow-pending-deletion.decorator';
import {
  UpdateNotificationSettingsDto,
  UpdateInterestsDto,
  UpdateAccountDto,
  UpdatePrivacyDto,
  UpdateJourneyDto,
} from './schemas/settings.schema';

@Controller('settings')
export class SettingsController {
  constructor(private readonly settingsService: SettingsService) {}

  @Get('notifications')
  async getNotificationSettings(@CurrentUser() user: Principal) {
    return this.settingsService.getNotificationSettings(user.userId);
  }

  @Put('notifications')
  async updateNotificationSettings(
    @CurrentUser() user: Principal,
    @Body() body: UpdateNotificationSettingsDto,
  ) {
    return this.settingsService.updateNotificationSettings(user.userId, body);
  }

  @Get('interests')
  async getInterests(@CurrentUser() user: Principal) {
    return this.settingsService.getInterests(user.userId);
  }

  @Put('interests')
  async updateInterests(@CurrentUser() user: Principal, @Body() body: UpdateInterestsDto) {
    return this.settingsService.updateInterests(user.userId, body);
  }

  @Put('journey')
  async updateJourney(@CurrentUser() user: Principal, @Body() body: UpdateJourneyDto) {
    return this.settingsService.updateJourneyPoint(user.userId, body.journeyPoint);
  }

  @Get('account')
  async getAccount(@CurrentUser() user: Principal) {
    return this.settingsService.getAccount(user.userId);
  }

  @Put('account')
  async updateAccount(@CurrentUser() user: Principal, @Body() body: UpdateAccountDto) {
    return this.settingsService.updateAccount(user.userId, body);
  }

  @Get('privacy')
  async getPrivacy(@CurrentUser() user: Principal) {
    return this.settingsService.getPrivacy(user.userId);
  }

  @Put('privacy')
  async updatePrivacy(@CurrentUser() user: Principal, @Body() body: UpdatePrivacyDto) {
    return this.settingsService.updatePrivacy(user.userId, body);
  }

  @Get('blocked')
  async listBlocked(@CurrentUser() user: Principal) {
    return this.settingsService.listBlocked(user.userId);
  }

  @Delete('interests/:topicName')
  async removeInterest(@CurrentUser() user: Principal, @Param('topicName') topicName: string) {
    return this.settingsService.removeInterest(user.userId, topicName);
  }

  @Get('account/export')
  async getAccountExport(@CurrentUser() user: Principal) {
    return this.settingsService.getAccountExport(user.userId);
  }

  @Post('account/export')
  async exportAccountData(@CurrentUser() user: Principal) {
    return this.settingsService.exportAccountData(user.userId);
  }

  @Post('account/delete')
  async requestAccountDeletion(@CurrentUser() user: Principal) {
    return this.settingsService.requestAccountDeletion(user.userId);
  }

  @Post('account/delete/cancel')
  @AllowPendingDeletion()
  async cancelAccountDeletion(@CurrentUser() user: Principal) {
    return this.settingsService.cancelAccountDeletion(user.userId);
  }
}

/** Block and unblock live outside the /settings prefix to keep their original paths. */
@Controller('users')
export class BlocksController {
  constructor(private readonly settingsService: SettingsService) {}

  @Post(':id/block')
  async block(@CurrentUser() user: Principal, @Param('id') id: string) {
    return this.settingsService.blockUser(user.userId, id);
  }

  @Delete(':id/block')
  async unblock(@CurrentUser() user: Principal, @Param('id') id: string) {
    return this.settingsService.unblockUser(user.userId, id);
  }
}
