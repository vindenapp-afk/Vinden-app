import { Body, Controller, Delete, Get, HttpCode, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RateLimit } from '../../common/decorators/rate-limit.decorator';
import { Principal } from '../../common/guards/auth.guard';
import { GithubService } from '../../domain/github';
import { CompleteGithubDto } from './schemas/github.schema';

/**
 * GitHub App connection for the signed-in user. The browser leaves for
 * GitHub with the URL from /connect and comes back to /settings/github, which
 * posts { state, code } to /complete with the user's session.
 */
@ApiTags('github')
@Controller('integrations/github')
export class GithubController {
  constructor(private readonly github: GithubService) {}

  @Get()
  @ApiOperation({ summary: 'GitHub connection status (never includes tokens)' })
  status(@CurrentUser() user: Principal) {
    return this.github.status(user.userId);
  }

  @Post('connect')
  @HttpCode(200)
  @RateLimit('github')
  @ApiOperation({ summary: 'Start connecting GitHub: returns the GitHub authorize URL and state' })
  connect(@CurrentUser() user: Principal) {
    return this.github.start(user.userId);
  }

  @Post('complete')
  @HttpCode(200)
  @RateLimit('github')
  @ApiOperation({ summary: 'Finish connecting GitHub with the code GitHub returned' })
  complete(@CurrentUser() user: Principal, @Body() body: CompleteGithubDto) {
    return this.github.complete(user.userId, body.state, body.code);
  }

  @Delete()
  @ApiOperation({
    summary: 'Disconnect GitHub: revoke the authorization at GitHub and delete tokens',
  })
  disconnect(@CurrentUser() user: Principal) {
    return this.github.disconnect(user.userId);
  }

  @Get('repos')
  @ApiOperation({ summary: 'Repositories the user granted this app (for the project picker)' })
  repos(@CurrentUser() user: Principal) {
    return this.github.listRepos(user.userId);
  }
}
