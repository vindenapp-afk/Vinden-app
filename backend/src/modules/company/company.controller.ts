import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { ZodValidationPipe } from 'nestjs-zod';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Principal } from '../../common/guards/auth.guard';
import { RateLimit } from '../../common/decorators/rate-limit.decorator';
import { CompanyService } from './company.service';
import { MembersService } from './members.service';
import { PeopleService } from './people.service';
import { OverviewService } from './overview.service';
import { RecruitingService } from './recruiting.service';
import { InterviewsService } from './interviews.service';
import {
  addMemberSchema,
  AddMemberDto,
  applicantListSchema,
  ApplicantListDto,
  applicationStatusSchema,
  ApplicationStatusDto,
  createCompanySchema,
  CreateCompanyDto,
  followSchema,
  FollowDto,
  interviewListSchema,
  InterviewListDto,
  listQuerySchema,
  ListQueryDto,
  panelListSchema,
  PanelListDto,
  reportCompanySchema,
  ReportCompanyDto,
  scheduleInterviewSchema,
  ScheduleInterviewDto,
  shareJobSchema,
  ShareJobDto,
  updateCompanySchema,
  UpdateCompanyDto,
  updateInterviewSchema,
  UpdateInterviewDto,
  updateMemberSchema,
  UpdateMemberDto,
} from './schemas/company.schema';
import {
  createJobBodySchema,
  CreateJobBodyDto,
  setJobStatusSchema,
  SetJobStatusDto,
  updateJobSchema,
  UpdateJobDto,
} from '../jobs/schemas/job.schema';

/**
 * Stage 8 — Company & Recruiter Panel REST surface (all behind global auth +
 * onboarding). Public profile reads and the recruiter admin panel share the
 * `/companies` prefix; recruiter routes assert the §15.2 role inside the
 * service. Literal segments (`mine`, `jobs/panel`) are declared before their
 * `:id`/`:jobId` siblings so Express matches them.
 */
@Controller('companies')
export class CompanyController {
  constructor(
    private readonly company: CompanyService,
    private readonly members: MembersService,
    private readonly people: PeopleService,
    private readonly overview: OverviewService,
    private readonly recruiting: RecruitingService,
    private readonly interviews: InterviewsService,
  ) {}

  // ---- Company CRUD ----
  @Get('mine')
  mine(@CurrentUser() user: Principal) {
    return this.company.mine(user.userId);
  }

  @Post()
  @RateLimit('default')
  create(
    @CurrentUser() user: Principal,
    @Body(new ZodValidationPipe(createCompanySchema)) body: CreateCompanyDto,
  ) {
    return this.company.create(user.userId, body);
  }

  @Get(':id')
  get(@CurrentUser() user: Principal, @Param('id') id: string) {
    return this.company.getHeader(user.userId, id);
  }

  @Patch(':id')
  update(
    @CurrentUser() user: Principal,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updateCompanySchema)) body: UpdateCompanyDto,
  ) {
    return this.company.update(user.userId, id, body);
  }

  @Delete(':id')
  remove(@CurrentUser() user: Principal, @Param('id') id: string) {
    return this.company.remove(user.userId, id);
  }

  @Post(':id/follow')
  @HttpCode(200)
  follow(
    @CurrentUser() user: Principal,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(followSchema)) body: FollowDto,
  ) {
    return this.company.toggleFollow(user.userId, id, body?.following);
  }

  @Post(':id/report')
  @HttpCode(200)
  @RateLimit('default')
  report(
    @CurrentUser() user: Principal,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(reportCompanySchema)) body: ReportCompanyDto,
  ) {
    return this.company.report(user.userId, id, body);
  }

  // ---- Public profile tabs ----
  @Get(':id/people')
  peopleTab(
    @CurrentUser() user: Principal,
    @Param('id') id: string,
    @Query(new ZodValidationPipe(listQuerySchema)) query: ListQueryDto,
  ) {
    return this.people.people(user.userId, id, query);
  }

  @Get(':id/overview')
  overviewTab(@CurrentUser() user: Principal, @Param('id') id: string) {
    return this.overview.overview(user.userId, id);
  }

  @Get(':id/about')
  aboutTab(@CurrentUser() user: Principal, @Param('id') id: string) {
    return this.overview.about(user.userId, id);
  }

  // ---- Members (admin panel) ----
  @Get(':id/members')
  listMembers(
    @CurrentUser() user: Principal,
    @Param('id') id: string,
    @Query(new ZodValidationPipe(listQuerySchema)) query: ListQueryDto,
  ) {
    return this.members.list(user.userId, id, query);
  }

  @Post(':id/members')
  addMember(
    @CurrentUser() user: Principal,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(addMemberSchema)) body: AddMemberDto,
  ) {
    return this.members.add(user.userId, id, body);
  }

  @Patch(':id/members/:userId')
  updateMember(
    @CurrentUser() user: Principal,
    @Param('id') id: string,
    @Param('userId') targetUserId: string,
    @Body(new ZodValidationPipe(updateMemberSchema)) body: UpdateMemberDto,
  ) {
    return this.members.update(user.userId, id, targetUserId, body);
  }

  @Delete(':id/members/:userId')
  removeMember(
    @CurrentUser() user: Principal,
    @Param('id') id: string,
    @Param('userId') targetUserId: string,
  ) {
    return this.members.remove(user.userId, id, targetUserId);
  }

  // ---- Interviews (company tab) ----
  @Get(':id/interviews')
  companyInterviews(
    @CurrentUser() user: Principal,
    @Param('id') id: string,
    @Query(new ZodValidationPipe(interviewListSchema)) query: InterviewListDto,
  ) {
    return this.interviews.listByCompany(user.userId, id, query);
  }

  // ---- Job panel (recruiter-gated inside the service) ----
  @Post(':id/jobs')
  @RateLimit('default')
  createJob(
    @CurrentUser() user: Principal,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(createJobBodySchema)) body: CreateJobBodyDto,
  ) {
    return this.recruiting.createJob(user.userId, id, body);
  }

  @Get(':id/jobs/panel')
  panel(
    @CurrentUser() user: Principal,
    @Param('id') id: string,
    @Query(new ZodValidationPipe(panelListSchema)) query: PanelListDto,
  ) {
    return this.recruiting.listPanel(user.userId, id, query);
  }

  // Public Jobs tab (active only). Declared after `jobs/panel` (literal wins).
  @Get(':id/jobs')
  jobsTab(
    @CurrentUser() user: Principal,
    @Param('id') id: string,
    @Query(new ZodValidationPipe(listQuerySchema)) query: ListQueryDto,
  ) {
    return this.overview.jobsTab(user.userId, id, query);
  }

  @Get(':id/jobs/:jobId/summary')
  jobSummary(
    @CurrentUser() user: Principal,
    @Param('id') id: string,
    @Param('jobId') jobId: string,
  ) {
    return this.recruiting.jobSummary(user.userId, id, jobId);
  }

  @Get(':id/jobs/:jobId/applicants')
  applicants(
    @CurrentUser() user: Principal,
    @Param('id') id: string,
    @Param('jobId') jobId: string,
    @Query(new ZodValidationPipe(applicantListSchema)) query: ApplicantListDto,
  ) {
    return this.recruiting.listApplicants(user.userId, id, jobId, query);
  }

  @Patch(':id/jobs/:jobId')
  updateJob(
    @CurrentUser() user: Principal,
    @Param('id') id: string,
    @Param('jobId') jobId: string,
    @Body(new ZodValidationPipe(updateJobSchema)) body: UpdateJobDto,
  ) {
    return this.recruiting.updateJob(user.userId, id, jobId, body);
  }

  @Post(':id/jobs/:jobId/status')
  @HttpCode(200)
  setJobStatus(
    @CurrentUser() user: Principal,
    @Param('id') id: string,
    @Param('jobId') jobId: string,
    @Body(new ZodValidationPipe(setJobStatusSchema)) body: SetJobStatusDto,
  ) {
    return this.recruiting.setJobStatus(user.userId, id, jobId, body.to);
  }

  @Delete(':id/jobs/:jobId')
  deleteJob(
    @CurrentUser() user: Principal,
    @Param('id') id: string,
    @Param('jobId') jobId: string,
  ) {
    return this.recruiting.deleteJob(user.userId, id, jobId);
  }

  @Post(':id/jobs/:jobId/share')
  @HttpCode(200)
  @RateLimit('default')
  shareJob(
    @CurrentUser() user: Principal,
    @Param('id') id: string,
    @Param('jobId') jobId: string,
    @Body(new ZodValidationPipe(shareJobSchema)) body: ShareJobDto,
  ) {
    return this.recruiting.shareJob(user.userId, id, jobId, body);
  }
}

/**
 * Recruiter application detail + pipeline. `/applications/:id` resolves the
 * owning company internally and asserts recruiter (§15.2).
 */
@Controller('applications')
export class ApplicationsRecruiterController {
  constructor(
    private readonly recruiting: RecruitingService,
    private readonly interviews: InterviewsService,
  ) {}

  @Get(':id')
  detail(@CurrentUser() user: Principal, @Param('id') id: string) {
    return this.recruiting.getApplicationDetail(user.userId, id);
  }

  @Patch(':id/status')
  setStatus(
    @CurrentUser() user: Principal,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(applicationStatusSchema)) body: ApplicationStatusDto,
  ) {
    return this.recruiting.setApplicationStatus(user.userId, id, body.to);
  }

  @Get(':id/interviews')
  applicationInterviews(@CurrentUser() user: Principal, @Param('id') id: string) {
    return this.interviews.listForApplication(user.userId, id);
  }

  @Post(':id/interviews')
  @RateLimit('default')
  schedule(
    @CurrentUser() user: Principal,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(scheduleInterviewSchema)) body: ScheduleInterviewDto,
  ) {
    return this.interviews.schedule(user.userId, id, body);
  }
}

/** Interview reschedule / status / notes. */
@Controller('interviews')
export class InterviewsController {
  constructor(private readonly interviews: InterviewsService) {}

  @Patch(':id')
  patch(
    @CurrentUser() user: Principal,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updateInterviewSchema)) body: UpdateInterviewDto,
  ) {
    return this.interviews.patch(user.userId, id, body);
  }
}
