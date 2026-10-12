import { Controller, Get, Patch, Post, Delete, Param, Query, Body } from '@nestjs/common';
import { ZodValidationPipe } from 'nestjs-zod';
import { ProfileService } from './profile.service';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Principal } from '../../common/guards/auth.guard';
import {
  UpdateProfileDto,
  UserExperienceDto,
  UserEducationDto,
  UserSkillDto,
  UserSocialLinkDto,
  ProfilePostsQueryDto,
  profilePostsQuerySchema,
} from './schemas/profile.schema';

@Controller('profiles')
export class ProfileController {
  constructor(private readonly profileService: ProfileService) {}

  @Get(':username')
  async getProfile(@Param('username') username: string, @CurrentUser() user: Principal) {
    return this.profileService.getProfileByUsername(username, user.userId);
  }

  @Get(':username/timeline-activities')
  async getTimelineActivities(
    @Param('username') username: string,
    @CurrentUser() user: Principal,
    @Query('cursor') cursor?: string,
  ) {
    return this.profileService.getTimelineActivities(username, user.userId, cursor);
  }

  @Get(':username/posts')
  async getUserPosts(
    @Param('username') username: string,
    @CurrentUser() user: Principal,
    @Query(new ZodValidationPipe(profilePostsQuerySchema)) query: ProfilePostsQueryDto,
  ) {
    return this.profileService.getUserPosts(username, user.userId, query);
  }

  @Patch('me')
  async updateProfile(@CurrentUser() user: Principal, @Body() body: UpdateProfileDto) {
    return this.profileService.updateProfile(user.userId, body);
  }

  @Post('me/experiences')
  async addExperience(@CurrentUser() user: Principal, @Body() body: UserExperienceDto) {
    return this.profileService.addExperience(user.userId, body);
  }

  @Delete('me/experiences/:id')
  async deleteExperience(@CurrentUser() user: Principal, @Param('id') id: string) {
    return this.profileService.deleteExperience(user.userId, id);
  }

  @Post('me/educations')
  async addEducation(@CurrentUser() user: Principal, @Body() body: UserEducationDto) {
    return this.profileService.addEducation(user.userId, body);
  }

  @Delete('me/educations/:id')
  async deleteEducation(@CurrentUser() user: Principal, @Param('id') id: string) {
    return this.profileService.deleteEducation(user.userId, id);
  }

  @Post('me/skills')
  async addSkill(@CurrentUser() user: Principal, @Body() body: UserSkillDto) {
    return this.profileService.addSkill(user.userId, body);
  }

  @Delete('me/skills/:skill')
  async deleteSkill(@CurrentUser() user: Principal, @Param('skill') skill: string) {
    return this.profileService.deleteSkill(user.userId, skill);
  }

  @Post('me/social-links')
  async addSocialLink(@CurrentUser() user: Principal, @Body() body: UserSocialLinkDto) {
    return this.profileService.addSocialLink(user.userId, body);
  }

  @Delete('me/social-links/:platform')
  async deleteSocialLink(@CurrentUser() user: Principal, @Param('platform') platform: string) {
    return this.profileService.deleteSocialLink(user.userId, platform);
  }
}
