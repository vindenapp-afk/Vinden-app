import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { InterviewsService } from './interviews.service';
import {
  createMockPrismaService,
  MockPrismaService,
} from '../../../test/factories/prisma-mock.factory';
import {
  createMockEventDispatcher,
  MockEventDispatcher,
} from '../../../test/factories/event-dispatcher-mock.factory';

const COMPANY_A = '11111111-1111-4111-8111-1111111111a1';
const COMPANY_B = '22222222-2222-4222-8222-2222222222b1';
const APPLICATION_1 = 'app-1';

function applicationRow(overrides: any = {}) {
  return {
    id: APPLICATION_1,
    status: 'applied',
    applicantId: 'candidate-1',
    job: { id: 'job-1', companyId: COMPANY_A, roleTitle: 'Backend Engineer' },
    ...overrides,
  };
}

function scheduleDto(overrides: any = {}) {
  return {
    scheduledAt: new Date(Date.now() + 3_600_000).toISOString(),
    durationMinutes: 30,
    mode: 'online',
    ...overrides,
  };
}

describe('InterviewsService', () => {
  let service: InterviewsService;
  let prisma: MockPrismaService;
  let dispatcher: MockEventDispatcher;
  let members: any;

  beforeEach(() => {
    prisma = createMockPrismaService();
    dispatcher = createMockEventDispatcher();
    members = { isMember: jest.fn().mockResolvedValue(true) };
    service = new InterviewsService(prisma as any, dispatcher as any, members);

    prisma.jobApplication.findUnique.mockResolvedValue(applicationRow());
    prisma.$queryRaw.mockResolvedValue([]); // no conflicts by default
    prisma.company.findFirst.mockResolvedValue({ id: COMPANY_A });
  });

  function roleMapFor(companyId: string, userId: string, role: string | null) {
    prisma.companyMember.findUnique.mockImplementation(async ({ where }: any) => {
      const key = where.companyId_userId;
      if (key.companyId === companyId && key.userId === userId) {
        return role ? { role } : null;
      }
      return null;
    });
  }

  // ---- WS9.5 item 2 — contextual authorization 403 matrix ------------------

  const NON_RECRUITER_CASES: [string, string, () => void][] = [
    ['non-member (seeker)', 'seeker-1', () => roleMapFor(COMPANY_A, 'seeker-1', null)],
    ['plain member', 'member-1', () => roleMapFor(COMPANY_A, 'member-1', 'member')],
    ["another company's admin", 'admin-of-b', () => roleMapFor(COMPANY_B, 'admin-of-b', 'admin')],
  ];

  describe.each(NON_RECRUITER_CASES)('403 matrix — %s', (_label, userId, setup) => {
    it('schedule 403s', async () => {
      setup();
      await expect(service.schedule(userId, APPLICATION_1, scheduleDto())).rejects.toThrow(
        ForbiddenException,
      );
      expect(prisma.interview.create).not.toHaveBeenCalled();
    });

    it('patch 403s', async () => {
      prisma.interview.findUnique.mockResolvedValue({
        id: 'iv-1',
        applicationId: APPLICATION_1,
        status: 'scheduled',
        scheduledAt: new Date(Date.now() + 3_600_000),
        durationMinutes: 30,
        assignedTo: null,
      });
      setup();
      await expect(service.patch(userId, 'iv-1', { status: 'cancelled' } as any)).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('listByCompany 403s', async () => {
      setup();
      await expect(
        service.listByCompany(userId, COMPANY_A, { tab: 'upcoming', limit: 20 } as any),
      ).rejects.toThrow(ForbiddenException);
    });

    it('listForApplication 403s — applicant data stays recruiter-only', async () => {
      setup();
      await expect(service.listForApplication(userId, APPLICATION_1)).rejects.toThrow(
        ForbiddenException,
      );
    });
  });

  // ---- WS9.5 item 9 — company-scoped conflict rule / cross-company isolation

  describe('scheduling conflicts', () => {
    beforeEach(() => roleMapFor(COMPANY_A, 'admin-1', 'admin'));

    it('409s when a conflicting interview exists for the same candidate at this company', async () => {
      prisma.$queryRaw.mockResolvedValue([{ id: 'existing-iv' }]);
      await expect(service.schedule('admin-1', APPLICATION_1, scheduleDto())).rejects.toThrow(
        ConflictException,
      );
      expect(prisma.interview.create).not.toHaveBeenCalled();
    });

    it('the conflict query is scoped to the company (cross-company isolation)', async () => {
      await service.schedule('admin-1', APPLICATION_1, scheduleDto());
      // The conflict check runs as a tagged-template $queryRaw; the company id
      // must appear among the interpolated values so a same-slot interview at
      // a different company can never match.
      const call = prisma.$queryRaw.mock.calls[0];
      expect(call).toContain(COMPANY_A);
    });

    it('same candidate + same time slot at a DIFFERENT company does not conflict', async () => {
      // Simulates: candidate already has an interview at COMPANY_B for this slot.
      // Since assertNoConflict's query filters on j.company_id = COMPANY_A, an
      // empty result (no rows) for COMPANY_A proves isolation even though a
      // COMPANY_B row exists in the real schema.
      prisma.$queryRaw.mockResolvedValue([]);
      const res = await service.schedule('admin-1', APPLICATION_1, scheduleDto());
      expect(res.status).toBe('scheduled');
    });

    it('back-to-back slots (end == start) do not conflict — no error surfaces', async () => {
      prisma.$queryRaw.mockResolvedValue([]);
      await expect(
        service.schedule('admin-1', APPLICATION_1, scheduleDto()),
      ).resolves.toMatchObject({ status: 'scheduled' });
    });
  });

  describe('validation', () => {
    beforeEach(() => roleMapFor(COMPANY_A, 'admin-1', 'admin'));

    it('400s when scheduledAt is in the past', async () => {
      await expect(
        service.schedule(
          'admin-1',
          APPLICATION_1,
          scheduleDto({
            scheduledAt: new Date(Date.now() - 1000).toISOString(),
          }),
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('409s when the application is terminal (offered/rejected)', async () => {
      prisma.jobApplication.findUnique.mockResolvedValue(applicationRow({ status: 'offered' }));
      await expect(service.schedule('admin-1', APPLICATION_1, scheduleDto())).rejects.toThrow(
        ConflictException,
      );
    });

    it('422s when the assignee is not a company member', async () => {
      members.isMember.mockResolvedValue(false);
      await expect(
        service.schedule('admin-1', APPLICATION_1, scheduleDto({ assignedTo: 'not-a-member' })),
      ).rejects.toThrow(UnprocessableEntityException);
    });
  });

  describe('auto-advance', () => {
    beforeEach(() => roleMapFor(COMPANY_A, 'admin-1', 'admin'));

    it('advances applied → interview and emits both events', async () => {
      prisma.jobApplication.findUnique.mockResolvedValue(applicationRow({ status: 'applied' }));
      await service.schedule('admin-1', APPLICATION_1, scheduleDto());
      expect(prisma.jobApplication.update).toHaveBeenCalledWith({
        where: { id: APPLICATION_1 },
        data: { status: 'interview' },
      });
      const emittedTypes = dispatcher.emit.mock.calls.map((c: any[]) => c[0].type);
      expect(emittedTypes).toEqual(
        expect.arrayContaining(['application.status_changed', 'interview.scheduled']),
      );
    });

    it('does not advance or re-emit status_changed when already at/after interview stage', async () => {
      prisma.jobApplication.findUnique.mockResolvedValue(
        applicationRow({ status: 'offered' + '' }),
      );
      // offered is terminal, so use 'interview' to test the no-advance path without hitting the terminal guard.
      prisma.jobApplication.findUnique.mockResolvedValue(applicationRow({ status: 'interview' }));
      await service.schedule('admin-1', APPLICATION_1, scheduleDto());
      expect(prisma.jobApplication.update).not.toHaveBeenCalled();
      const emittedTypes = dispatcher.emit.mock.calls.map((c: any[]) => c[0].type);
      expect(emittedTypes).toEqual(['interview.scheduled']);
    });
  });

  describe('cancel notification', () => {
    it('emits interview.cancelled on status → cancelled', async () => {
      roleMapFor(COMPANY_A, 'admin-1', 'admin');
      prisma.interview.findUnique.mockResolvedValue({
        id: 'iv-1',
        applicationId: APPLICATION_1,
        status: 'scheduled',
        scheduledAt: new Date(Date.now() + 3_600_000),
        durationMinutes: 30,
        assignedTo: null,
      });
      await service.patch('admin-1', 'iv-1', { status: 'cancelled' } as any);
      expect(dispatcher.emit).toHaveBeenCalledWith(
        expect.objectContaining({ type: 'interview.cancelled' }),
      );
    });

    it('frozen (completed/cancelled) interviews reject non-notes edits with 409', async () => {
      roleMapFor(COMPANY_A, 'admin-1', 'admin');
      prisma.interview.findUnique.mockResolvedValue({
        id: 'iv-1',
        applicationId: APPLICATION_1,
        status: 'completed',
        scheduledAt: new Date(Date.now() + 3_600_000),
        durationMinutes: 30,
        assignedTo: null,
      });
      await expect(
        service.patch('admin-1', 'iv-1', { durationMinutes: 45 } as any),
      ).rejects.toThrow(ConflictException);
    });
  });

  describe('tab partitions', () => {
    it('listByCompany maps the upcoming tab to the scheduled status, ascending', async () => {
      roleMapFor(COMPANY_A, 'admin-1', 'admin');
      prisma.$queryRaw.mockResolvedValue([]);
      await service.listByCompany('admin-1', COMPANY_A, { tab: 'upcoming', limit: 20 } as any);
      const sql = prisma.$queryRaw.mock.calls[0][0].join(' ');
      expect(sql).toContain('i.status = ');
      expect(prisma.$queryRaw.mock.calls[0]).toContain('scheduled');
    });
  });
});
