import { Module } from '@nestjs/common';
import { AssessmentController } from './assessment.controller';
import { AssessmentService } from './assessment.service';
import { InterviewController } from './interview.controller';
import { INTERVIEW_COMPLETION_HOOK, InterviewService } from './interview.service';

@Module({
  controllers: [InterviewController, AssessmentController],
  providers: [
    AssessmentService,
    InterviewService,
    {
      // When an interview ends, build the work's assessment report.
      provide: INTERVIEW_COMPLETION_HOOK,
      inject: [AssessmentService],
      useFactory: (assessments: AssessmentService) => (sessionId: string) =>
        assessments.buildForSession(sessionId),
    },
  ],
  exports: [InterviewService, AssessmentService],
})
export class AssessmentModule {}
