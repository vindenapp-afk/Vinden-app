import { Controller, Get, Post, Patch, Delete, Param, Body, Query } from '@nestjs/common';
import { ContentService } from './content.service';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RateLimit } from '../../common/decorators/rate-limit.decorator';
import { Principal } from '../../common/guards/auth.guard';
import { CreatePostDto, UpdatePostDto } from './schemas/post.schema';

@Controller('posts')
export class ContentController {
  constructor(private readonly content: ContentService) {}

  @Post()
  @RateLimit('default')
  async create(@CurrentUser() user: Principal, @Body() body: CreatePostDto) {
    return this.content.createPost(user.userId, body);
  }

  // Stage 8 (WS4.3) — Overview-rail "view all". Literal `company` segment is
  // declared before `:id` so Express matches it first.
  @Get('company/:companyId')
  async companyPosts(
    @Param('companyId') companyId: string,
    @Query('type') type: string | undefined,
    @Query('cursor') cursor: string | undefined,
  ) {
    const t = type === 'post' || type === 'blog' ? type : 'all';
    return this.content.listCompanyPostsPaged(companyId, t, cursor);
  }

  @Get(':id')
  async getOne(@CurrentUser() user: Principal, @Param('id') id: string) {
    return this.content.getPost(user.userId, id);
  }

  @Patch(':id')
  async update(
    @CurrentUser() user: Principal,
    @Param('id') id: string,
    @Body() body: UpdatePostDto,
  ) {
    return this.content.updatePost(user.userId, id, body);
  }

  @Delete(':id')
  async remove(@CurrentUser() user: Principal, @Param('id') id: string) {
    return this.content.deletePost(user.userId, id);
  }
}
