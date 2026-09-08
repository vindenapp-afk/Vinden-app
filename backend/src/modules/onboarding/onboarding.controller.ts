import { Controller, Put, Post, Body, HttpCode, HttpStatus } from '@nestjs/common';
import { OnboardingService } from './onboarding.service';
import { SkipOnboardingCheck } from '../../common/decorators/skip-onboarding.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Principal } from '../../common/guards/auth.guard';
import { ProfileBaseDto, RoleDto, InterestsDto, CommunitiesDto } from './schemas/onboarding.schema';

@Controller('onboarding')
@SkipOnboardingCheck() // Required because the user is in pending_onboarding
export class OnboardingController {
  constructor(private readonly onboardingService: OnboardingService) {}

  @Put('profile-base')
  async updateProfileBase(@CurrentUser() user: Principal, @Body() body: ProfileBaseDto) {
    return this.onboardingService.updateProfileBase(user.userId, body);
  }

  @Post('role')
  async setRole(@CurrentUser() user: Principal, @Body() body: RoleDto) {
    return this.onboardingService.setRole(user.userId, body);
  }

  @Post('interests')
  async setInterests(@CurrentUser() user: Principal, @Body() body: InterestsDto) {
    return this.onboardingService.setInterests(user.userId, body);
  }

  @Post('communities')
  async setCommunities(@CurrentUser() user: Principal, @Body() body: CommunitiesDto) {
    return this.onboardingService.setCommunities(user.userId, body);
  }

  @Post('complete')
  @HttpCode(HttpStatus.OK)
  async completeOnboarding(@CurrentUser() user: Principal) {
    return this.onboardingService.completeOnboarding(user.userId);
  }
}
