import { Controller, Post, Body, Param, HttpCode } from '@nestjs/common';
import { MediaService } from './media.service';
import { PresignRequestDto } from './schemas/media.schema';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Principal } from '../../common/guards/auth.guard';
import { SkipOnboardingCheck } from '../../common/decorators/skip-onboarding.decorator';
import { MediaKind } from '@prisma/client';

@Controller('media')
export class MediaController {
  constructor(private readonly mediaService: MediaService) {}

  /**
   * Request a presigned URL for direct S3 upload.
   * Exempt from onboarding check so users can upload avatars during onboarding.
   */
  @Post('presign')
  @SkipOnboardingCheck()
  async requestPresignedUrl(
    @Body() body: PresignRequestDto,
    @CurrentUser() user: Principal,
  ) {
    return this.mediaService.generatePresignedUrl(
      user.userId,
      body.kind as MediaKind,
      body.contentType,
      body.byteSize,
    );
  }

  /**
   * Complete the upload, triggering server-side re-validation
   * and moving the asset to the 'ready' state.
   */
  @Post(':id/complete')
  @HttpCode(200)
  @SkipOnboardingCheck()
  async completeUpload(
    @Param('id') mediaId: string,
    @CurrentUser() user: Principal,
  ) {
    return this.mediaService.completeUpload(user.userId, mediaId);
  }
}
