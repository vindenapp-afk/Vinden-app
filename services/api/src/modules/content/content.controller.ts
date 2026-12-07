import { Controller, Get, Delete, Param, Query } from '@nestjs/common';
import { ContentService } from './content.service';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Principal } from '../../common/guards/auth.guard';

@Controller('posts')
export class ContentController {
  constructor(private readonly content: ContentService) {}

  // Stage 8 (WS4.3) — Overview-rail "view all". Literal `company` segment is
  // declared before `:id` so Express matches it first.
  @Get('company/:companyId')
  async companyPosts(
    @Param('companyId') companyId: string,
    @Query('type') type: string | undefined,
    @Query('cursor') cursor: string | undefined,
  ) {
    const t = type === 'post' ? type : 'all';
    return this.content.listCompanyPostsPaged(companyId, t, cursor);
  }

  @Get(':id')
  async getOne(@CurrentUser() user: Principal, @Param('id') id: string) {
    return this.content.getPost(user.userId, id);
  }

  @Delete(':id')
  async remove(@CurrentUser() user: Principal, @Param('id') id: string) {
    return this.content.deletePost(user.userId, id);
  }
}
