import { ConflictException, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { ApplicationsService } from './applications.service';
import {
  createMockPrismaService,
  MockPrismaService,
} from '../../../test/factories/prisma-mock.factory';
import {
  createMockEventDispatcher,
  MockEventDispatcher,
} from '../../../test/factories/event-dispatcher-mock.factory';

function jobRow(overrides: any = {}) {
  return {
    id: 'j1',
    status: 'active',
    deletedAt: null,
    companyDeleted: null,
    hiringContactId: 'hc1',
    companyCreatedBy: 'owner1',
    companyId: 'c1',
    companyName: 'Acme',
    roleTitle: 'Backend Engineer',
    ...overrides,
  };
}

function p2002() {
  return new Prisma.PrismaClientKnownRequestError('dup', {
    code: 'P2002',
    clientVersion: 'x',
  });
}

describe('ApplicationsService.apply', () => {
  let service: ApplicationsService;
  let prisma: MockPrismaService;
  let dispatcher: MockEventDispatcher;
  const discovery = { hydrateCards: jest.fn() } as any;

  beforeEach(() => {
    prisma = createMockPrismaService();
    dispatcher = createMockEventDispatcher();
    service = new ApplicationsService(prisma as any, dispatcher as any, discovery);
  });

  it('applies: snapshots the résumé media id and emits application.submitted', async () => {
    prisma.$queryRaw.mockResolvedValue([jobRow()]);
    prisma.candidateResume.findUnique.mockResolvedValue({ resumeMediaId: 'media-1' });
    prisma.jobApplication.create.mockResolvedValue({});
    prisma.jobApplication.findUnique.mockResolvedValue({
      id: 'app1',
      status: 'applied',
      appliedAt: new Date(),
      resumeMediaId: 'media-1',
    });

    const res = await service.apply('u1', 'j1', {} as any);
    expect(res).toMatchObject({ id: 'app1', resumeMediaId: 'media-1' });
    expect(prisma.jobApplication.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ resumeMediaId: 'media-1' }) }),
    );
    const emitted = dispatcher.emit.mock.calls[0][0];
    expect(emitted.type).toBe('application.submitted');
    expect(emitted.payload.targetUserId).toBe('hc1');
  });

  it('422 resume_required when no résumé is uploaded', async () => {
    prisma.$queryRaw.mockResolvedValue([jobRow()]);
    prisma.candidateResume.findUnique.mockResolvedValue(null);
    await expect(service.apply('u1', 'j1', {} as any)).rejects.toThrow(
      UnprocessableEntityException,
    );
  });

  it('409 job_closed on a closed job', async () => {
    prisma.$queryRaw.mockResolvedValue([jobRow({ status: 'closed' })]);
    await expect(service.apply('u1', 'j1', {} as any)).rejects.toThrow(ConflictException);
  });

  it('404 on a draft job', async () => {
    prisma.$queryRaw.mockResolvedValue([jobRow({ status: 'draft' })]);
    await expect(service.apply('u1', 'j1', {} as any)).rejects.toThrow(NotFoundException);
  });

  it('404 when the company is deleted', async () => {
    prisma.$queryRaw.mockResolvedValue([jobRow({ companyDeleted: new Date() })]);
    await expect(service.apply('u1', 'j1', {} as any)).rejects.toThrow(NotFoundException);
  });

  it('409 already_applied on the unique-constraint violation', async () => {
    prisma.$queryRaw.mockResolvedValue([jobRow()]);
    prisma.candidateResume.findUnique.mockResolvedValue({ resumeMediaId: 'media-1' });
    prisma.jobApplication.create.mockRejectedValue(p2002());
    await expect(service.apply('u1', 'j1', {} as any)).rejects.toThrow(ConflictException);
  });

  it('falls back to the company creator when there is no hiring contact', async () => {
    prisma.$queryRaw.mockResolvedValue([jobRow({ hiringContactId: null })]);
    prisma.candidateResume.findUnique.mockResolvedValue({ resumeMediaId: 'media-1' });
    prisma.jobApplication.create.mockResolvedValue({});
    prisma.jobApplication.findUnique.mockResolvedValue({ id: 'app1' });
    await service.apply('u1', 'j1', {} as any);
    expect(dispatcher.emit.mock.calls[0][0].payload.targetUserId).toBe('owner1');
  });
});
