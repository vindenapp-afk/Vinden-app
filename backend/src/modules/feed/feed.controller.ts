import { Controller, Get, Query } from '@nestjs/common';
import { FeedService } from './feed.service';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Principal } from '../../common/guards/auth.guard';
import { HomeFeedQueryDto } from './schemas/feed.schema';

@Controller('feed')
export class FeedController {
  constructor(private readonly feed: FeedService) {}

  @Get('home')
  async home(@CurrentUser() user: Principal, @Query() query: HomeFeedQueryDto) {
    return this.feed.home(user.userId, query);
  }
}
