import { UnprocessableEntityException } from '@nestjs/common';
import { ResumeService } from './resume.service';
import {
  createMockPrismaService,
  MockPrismaService,
} from '../../../test/factories/prisma-mock.factory';
import {
  createMockEventDispatcher,
  MockEventDispatcher,
} from '../../../test/factories/event-dispatcher-mock.factory';

const MEDIA_ID = '00000000-0000-0000-0000-0000000000f1';

describe('ResumeService', () => {
  let service: ResumeService;
  let prisma: MockPrismaService;
  let dispatcher: MockEventDispatcher;
  const storage = { generatePresignedGetUrl: jest.fn().mockResolvedValue('https://signed') } as any;

  beforeEach(() => {
    prisma = createMockPrismaService();
    dispatcher = createMockEventDispatcher();
    service = new ResumeService(prisma as any, storage, dispatcher as any);
  });

  it('upserts, clears keywords/status, and emits resume.uploaded on a valid résumé', async () => {
    prisma.mediaAsset.findUnique.mockResolvedValue({
      ownerUserId: 'u1',
      kind: 'resume',
      status: 'ready',
    });
    prisma.candidateResume.upsert.mockResolvedValue({});
    prisma.candidateResume.findUnique.mockResolvedValue({
      resumeMediaId: MEDIA_ID,
      status: 'processing',
      keywords: [],
      failureReason: null,
      parsedAt: null,
    });

    await service.put('u1', { resumeMediaId: MEDIA_ID });
    const upsertArg = prisma.candidateResume.upsert.mock.calls[0][0];
    expect(upsertArg.update).toMatchObject({ status: 'processing', keywords: [], parsedAt: null });
    expect(dispatcher.emit).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'resume.uploaded' }),
    );
  });

  it('422s when the media is not owned by the viewer', async () => {
    prisma.mediaAsset.findUnique.mockResolvedValue({
      ownerUserId: 'someone-else',
      kind: 'resume',
      status: 'ready',
    });
    await expect(service.put('u1', { resumeMediaId: MEDIA_ID })).rejects.toThrow(
      UnprocessableEntityException,
    );
  });

  it('422s when the media kind is not resume', async () => {
    prisma.mediaAsset.findUnique.mockResolvedValue({
      ownerUserId: 'u1',
      kind: 'avatar',
      status: 'ready',
    });
    await expect(service.put('u1', { resumeMediaId: MEDIA_ID })).rejects.toThrow(
      UnprocessableEntityException,
    );
  });

  it('422s when the media is not ready', async () => {
    prisma.mediaAsset.findUnique.mockResolvedValue({
      ownerUserId: 'u1',
      kind: 'resume',
      status: 'pending',
    });
    await expect(service.put('u1', { resumeMediaId: MEDIA_ID })).rejects.toThrow(
      UnprocessableEntityException,
    );
  });

  it('get returns uploaded:false when there is no résumé', async () => {
    prisma.candidateResume.findUnique.mockResolvedValue(null);
    expect(await service.get('u1')).toEqual({ uploaded: false });
  });

  it('get returns a fileUrl presign for an uploaded résumé', async () => {
    prisma.candidateResume.findUnique.mockResolvedValue({
      resumeMediaId: MEDIA_ID,
      status: 'ready',
      keywords: ['python'],
      failureReason: null,
      parsedAt: new Date(),
    });
    prisma.mediaAsset.findUnique.mockResolvedValue({ storageKey: 'k' });
    const res = await service.get('u1');
    expect(res).toMatchObject({ uploaded: true, status: 'ready', fileUrl: 'https://signed' });
  });
});
