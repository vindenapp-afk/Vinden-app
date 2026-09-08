import { Controller, Get, Post, Patch, Param, Body } from '@nestjs/common';
import { BlogService } from './blog.service';
import { PortfolioService } from './portfolio.service';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RateLimit } from '../../common/decorators/rate-limit.decorator';
import { Principal } from '../../common/guards/auth.guard';
import { CreateBlogDto, UpdateBlogDto } from './schemas/blog.schema';
import { CreatePortfolioDto, UpdatePortfolioDto } from './schemas/portfolio.schema';

/** WS4 — blog (article) and portfolio (work) editors. */
@Controller()
export class EditorController {
  constructor(
    private readonly blogs: BlogService,
    private readonly portfolios: PortfolioService,
  ) {}

  @Post('blogs')
  @RateLimit('default')
  async createBlog(@CurrentUser() user: Principal, @Body() body: CreateBlogDto) {
    return this.blogs.createBlog(user.userId, body);
  }

  @Get('blogs/:id')
  async getBlog(@CurrentUser() user: Principal, @Param('id') id: string) {
    return this.blogs.getBlog(user.userId, id);
  }

  @Patch('blogs/:id')
  async updateBlog(
    @CurrentUser() user: Principal,
    @Param('id') id: string,
    @Body() body: UpdateBlogDto,
  ) {
    return this.blogs.updateBlog(user.userId, id, body);
  }

  @Post('portfolios')
  @RateLimit('default')
  async createPortfolio(@CurrentUser() user: Principal, @Body() body: CreatePortfolioDto) {
    return this.portfolios.createPortfolio(user.userId, body);
  }

  @Get('portfolios/:id')
  async getPortfolio(@CurrentUser() user: Principal, @Param('id') id: string) {
    return this.portfolios.getPortfolio(user.userId, id);
  }

  @Patch('portfolios/:id')
  async updatePortfolio(
    @CurrentUser() user: Principal,
    @Param('id') id: string,
    @Body() body: UpdatePortfolioDto,
  ) {
    return this.portfolios.updatePortfolio(user.userId, id, body);
  }
}
