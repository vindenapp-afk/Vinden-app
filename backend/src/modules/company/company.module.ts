import { Module } from '@nestjs/common';
import { JobsModule } from '../jobs';
import { ContentModule } from '../content';
import { EventsModule } from '../events';
import { ProfileModule } from '../profile';
import { ConnectionsModule } from '../connections';
import {
  ApplicationsRecruiterController,
  CompanyController,
  InterviewsController,
} from './company.controller';
import { CompanyService } from './company.service';
import { MembersService } from './members.service';
import { PeopleService } from './people.service';
import { OverviewService } from './overview.service';
import { RecruitingService } from './recruiting.service';
import { InterviewsService } from './interviews.service';

/**
 * Stage 8: Company & Recruiter Panel. Owns all `companies`/`company_*`/
 * `interviews` writes. Imports the jobs/content/events/profile/connections
 * barrels (+ libs). NOTHING imports CompanyModule — EventsModule reaches the
 * §15.2 role check through `lib/company-access`, keeping the graph acyclic.
 * Services stay internal (no exports).
 */
@Module({
  imports: [JobsModule, ContentModule, EventsModule, ProfileModule, ConnectionsModule],
  controllers: [CompanyController, ApplicationsRecruiterController, InterviewsController],
  providers: [
    CompanyService,
    MembersService,
    PeopleService,
    OverviewService,
    RecruitingService,
    InterviewsService,
  ],
})
export class CompanyModule {}
