import { Controller, Get, Param } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Principal } from '../../common/guards/auth.guard';
import { AssessmentService } from './assessment.service';

@ApiTags('assessment')
@Controller('works/:postId/assessment')
export class AssessmentController {
  constructor(private readonly assessments: AssessmentService) {}

  @Get()
  @ApiOperation({ summary: "The candidate's view of their work's assessment report (owner only)" })
  get(@CurrentUser() user: Principal, @Param('postId') postId: string) {
    return this.assessments.candidateReport(user.userId, postId);
  }
}
