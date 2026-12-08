import { Body, Controller, Get, Param, Post, Put, Query, HttpCode } from '@nestjs/common';
import { ZodValidationPipe } from 'nestjs-zod';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Principal } from '../../common/guards/auth.guard';
import { RateLimit } from '../../common/decorators/rate-limit.decorator';
import { JobsService } from './jobs.service';
import { PreferencesService } from './preferences.service';
import { ResumeService } from './resume.service';
import { ApplicationsService } from './applications.service';
import { DiscoveryService } from './discovery.service';
import {
  putPreferencesSchema,
  PutPreferencesDto,
  putResumeSchema,
  PutResumeDto,
  applySchema,
  ApplyDto,
  reportJobSchema,
  ReportJobDto,
  ListJobsDto,
} from './schemas/job.schema';

/**
 * Stage 7 — Jobs seeker REST surface (all behind global auth + onboarding).
 * Literal paths (`preferences`, `resume`, `saved`, `applied`) are declared
 * before `:id` — Express matches in declaration order. Job creation has NO
 * route in Stage 7 (barrel-only; Stage 8's Company module owns it).
 */
@Controller('jobs')
export class JobsController {
  constructor(
    private readonly jobs: JobsService,
    private readonly preferences: PreferencesService,
    private readonly resume: ResumeService,
    private readonly applications: ApplicationsService,
    private readonly discovery: DiscoveryService,
  ) {}

  // ---- Preferences ----
  @Get('preferences')
  getPreferences(@CurrentUser() user: Principal) {
    return this.preferences.get(user.userId);
  }

  @Put('preferences')
  putPreferences(
    @CurrentUser() user: Principal,
    @Body(new ZodValidationPipe(putPreferencesSchema)) body: PutPreferencesDto,
  ) {
    return this.preferences.put(user.userId, body);
  }

  // ---- Résumé ----
  @Get('resume')
  getResume(@CurrentUser() user: Principal) {
    return this.resume.get(user.userId);
  }

  @Put('resume')
  @RateLimit('default')
  putResume(
    @CurrentUser() user: Principal,
    @Body(new ZodValidationPipe(putResumeSchema)) body: PutResumeDto,
  ) {
    return this.resume.put(user.userId, body);
  }

  // ---- Lists ----
  @Get()
  list(@CurrentUser() user: Principal, @Query() query: ListJobsDto) {
    return this.discovery.list(user.userId, query);
  }

  @Get('saved')
  saved(@CurrentUser() user: Principal, @Query() query: ListJobsDto) {
    return this.discovery.savedList(user.userId, query);
  }

  @Get('applied')
  applied(@CurrentUser() user: Principal, @Query() query: ListJobsDto) {
    return this.applications.appliedList(user.userId, query);
  }

  /** What applying would share right now (dry run, nothing written). */
  @Get('apply-preview')
  applyPreview(@CurrentUser() user: Principal) {
    return this.applications.applyPreview(user.userId);
  }

  @Get('applied/:applicationId/evidence')
  sharedEvidence(@CurrentUser() user: Principal, @Param('applicationId') applicationId: string) {
    return this.applications.sharedEvidence(user.userId, applicationId);
  }

  @Get(':id')
  detail(@CurrentUser() user: Principal, @Param('id') id: string) {
    return this.discovery.getDetail(user.userId, id);
  }

  // ---- Mutations ----
  @Post(':id/apply')
  @RateLimit('default')
  apply(
    @CurrentUser() user: Principal,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(applySchema)) body: ApplyDto,
  ) {
    return this.applications.apply(user.userId, id, body);
  }

  @Post(':id/save')
  @HttpCode(200)
  save(@CurrentUser() user: Principal, @Param('id') id: string) {
    return this.discovery.toggleSave(user.userId, id);
  }

  @Post(':id/hide')
  @HttpCode(200)
  hide(@CurrentUser() user: Principal, @Param('id') id: string) {
    return this.discovery.toggleHide(user.userId, id);
  }

  @Post(':id/report')
  @HttpCode(200)
  @RateLimit('default')
  report(
    @CurrentUser() user: Principal,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(reportJobSchema)) body: ReportJobDto,
  ) {
    return this.jobs.report(user.userId, id, body);
  }
}
