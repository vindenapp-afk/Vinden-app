import { Body, Controller, Get, HttpCode, Param, ParseIntPipe, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RateLimit } from '../../common/decorators/rate-limit.decorator';
import { Principal } from '../../common/guards/auth.guard';
import { InterviewService } from './interview.service';
import { AnswerDto, StartInterviewDto } from './schemas/interview.schema';

/** AI interview on an own, submitted and verified work (candidate only). */
@ApiTags('assessment')
@Controller('works/:postId/interview')
export class InterviewController {
  constructor(private readonly interviews: InterviewService) {}

  @Post()
  @HttpCode(200)
  @RateLimit('interview')
  @ApiOperation({ summary: 'Start (or resume) the one-time AI interview for a submitted work' })
  start(
    @CurrentUser() user: Principal,
    @Param('postId') postId: string,
    @Body() body: StartInterviewDto,
  ) {
    return this.interviews.start(
      user.userId,
      postId,
      body.roleFamily,
      body.consentPolicyVersion ?? null,
    );
  }

  @Get()
  @ApiOperation({ summary: 'The interview session: current question and answered history' })
  get(@CurrentUser() user: Principal, @Param('postId') postId: string) {
    return this.interviews.view(user.userId, postId);
  }

  @Post('turns/:idx/answer')
  @HttpCode(200)
  @RateLimit('interview')
  @ApiOperation({ summary: 'Answer a question (idempotent: an evaluated turn returns as stored)' })
  answer(
    @CurrentUser() user: Principal,
    @Param('postId') postId: string,
    @Param('idx', ParseIntPipe) idx: number,
    @Body() body: AnswerDto,
  ) {
    return this.interviews.answer(user.userId, postId, idx, body.answer);
  }
}
