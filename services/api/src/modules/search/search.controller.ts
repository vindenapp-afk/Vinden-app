import { Controller, Get, Delete, Query } from '@nestjs/common';
import { SearchService } from './search.service';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Principal } from '../../common/guards/auth.guard';
import { SearchQueryDto } from './schemas/search.schema';

@Controller('search')
export class SearchController {
  constructor(private readonly search: SearchService) {}

  @Get()
  async query(@CurrentUser() user: Principal, @Query() query: SearchQueryDto) {
    return this.search.search(user.userId, query);
  }

  @Get('recent')
  async recent(@CurrentUser() user: Principal) {
    return this.search.getRecent(user.userId);
  }

  @Delete('recent')
  async clearRecent(@CurrentUser() user: Principal) {
    return this.search.clearRecent(user.userId);
  }
}
