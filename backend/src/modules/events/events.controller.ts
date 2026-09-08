import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Param,
  Query,
  Body,
  Header,
  HttpCode,
} from '@nestjs/common';
import { ZodValidationPipe } from 'nestjs-zod';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Principal } from '../../common/guards/auth.guard';
import { EventsService } from './events.service';
import { RsvpService } from './rsvp.service';
import { DiscoveryService } from './discovery.service';
import {
  createEventSchema,
  updateEventSchema,
  reportEventSchema,
  CreateEventDto,
  UpdateEventDto,
  ListEventsDto,
  AttendeesQueryDto,
  ReportEventDto,
} from './schemas/event.schema';

/**
 * Stage 6 — Events REST surface. All routes behind the global auth + onboarding
 * guards. Literal paths (`sections`) are declared before `:id` (Express matches
 * in declaration order).
 */
@Controller()
export class EventsController {
  constructor(
    private readonly events: EventsService,
    private readonly rsvp: RsvpService,
    private readonly discovery: DiscoveryService,
  ) {}

  @Post('events')
  async create(
    @CurrentUser() user: Principal,
    @Body(new ZodValidationPipe(createEventSchema)) body: CreateEventDto,
  ) {
    return this.events.create(user.userId, body);
  }

  @Get('events')
  async list(@CurrentUser() user: Principal, @Query() query: ListEventsDto) {
    return this.discovery.list(user.userId, query);
  }

  @Get('events/sections')
  async sections(@CurrentUser() user: Principal) {
    return this.discovery.sections(user.userId);
  }

  @Get('events/:id')
  async detail(@CurrentUser() user: Principal, @Param('id') id: string) {
    return this.discovery.getDetail(user.userId, id);
  }

  @Get('events/:id/attendees')
  async attendees(
    @CurrentUser() user: Principal,
    @Param('id') id: string,
    @Query() query: AttendeesQueryDto,
  ) {
    return this.discovery.attendees(user.userId, id, query);
  }

  @Get('events/:id/calendar.ics')
  @Header('Content-Type', 'text/calendar; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="event.ics"')
  async calendar(@CurrentUser() user: Principal, @Param('id') id: string) {
    return this.discovery.ics(user.userId, id);
  }

  @Post('events/:id/publish')
  @HttpCode(200)
  async publish(@CurrentUser() user: Principal, @Param('id') id: string) {
    return this.events.publish(user.userId, id);
  }

  @Patch('events/:id')
  async update(
    @CurrentUser() user: Principal,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updateEventSchema)) body: UpdateEventDto,
  ) {
    return this.events.update(user.userId, id, body);
  }

  @Post('events/:id/cancel')
  @HttpCode(200)
  async cancel(@CurrentUser() user: Principal, @Param('id') id: string) {
    return this.events.cancel(user.userId, id);
  }

  @Post('events/:id/rsvp')
  @HttpCode(200)
  async attend(@CurrentUser() user: Principal, @Param('id') id: string) {
    return this.rsvp.attend(user.userId, id);
  }

  @Delete('events/:id/rsvp')
  async withdraw(@CurrentUser() user: Principal, @Param('id') id: string) {
    return this.rsvp.withdraw(user.userId, id);
  }

  @Post('events/:id/save')
  @HttpCode(200)
  async save(@CurrentUser() user: Principal, @Param('id') id: string) {
    return this.rsvp.save(user.userId, id);
  }

  @Post('events/:id/report')
  @HttpCode(200)
  async report(
    @CurrentUser() user: Principal,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(reportEventSchema)) body: ReportEventDto,
  ) {
    return this.events.report(user.userId, id, body);
  }
}
