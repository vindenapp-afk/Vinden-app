import { Controller, Get, Post, Patch, Param, Body } from '@nestjs/common';
import { PortfolioService } from './portfolio.service';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RateLimit } from '../../common/decorators/rate-limit.decorator';
import { Principal } from '../../common/guards/auth.guard';
import { CreatePortfolioDto, UpdatePortfolioDto } from './schemas/portfolio.schema';

/** WS4 — portfolio (work) editor. */
@Controller()
export class EditorController {
  constructor(private readonly portfolios: PortfolioService) {}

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
