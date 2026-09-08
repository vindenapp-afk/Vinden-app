import { NotFoundException } from '@nestjs/common';
import { VerificationService } from './verification.service';
import {
  createMockPrismaService,
  MockPrismaService,
} from '../../../test/factories/prisma-mock.factory';
import {
  createMockEventDispatcher,
  MockEventDispatcher,
} from '../../../test/factories/event-dispatcher-mock.factory';
import { DomainException } from '../../common/exceptions/domain.exception';
import * as workAccess from '../works/work-access.helper';

describe('VerificationService', () => {
  let service: VerificationService;
  let prisma: MockPrismaService;
  let dispatcher: MockEventDispatcher;

  beforeEach(() => {
    prisma = createMockPrismaService();
    dispatcher = createMockEventDispatcher();
    service = new VerificationService(prisma as any, dispatcher as any);
  });

  afterEach(() => jest.restoreAllMocks());

  describe('requestVerification', () => {
    beforeEach(() => {
      prisma.post.findFirst.mockResolvedValue({
        authorId: 'u1',
        portfolio: { githubUrl: 'https://github.com/h/repo' },
      });
      prisma.workVerification.findUnique.mockResolvedValue(null);
      prisma.workVerification.upsert.mockResolvedValue({
        postId: 'p1',
        status: 'processing',
        sourceType: 'github',
        sourceRef: 'https://github.com/h/repo',
        requestedAt: new Date(),
      });
    });

    it('happy path: upserts processing + emits work.verification.requested', async () => {
      const out = await service.requestVerification('u1', 'p1');
      expect(out.status).toBe('processing');
      expect(out.sourceType).toBe('github');
      const upsert = prisma.workVerification.upsert.mock.calls[0][0];
      expect(upsert.create).toMatchObject({
        status: 'processing',
        sourceRef: 'https://github.com/h/repo',
      });
      expect(dispatcher.emit).toHaveBeenCalledWith(
        expect.objectContaining({ type: 'work.verification.requested' }),
      );
    });

    it('404 for a missing / non-work / deleted post', async () => {
      prisma.post.findFirst.mockResolvedValue(null);
      await expect(service.requestVerification('u1', 'p1')).rejects.toThrow(NotFoundException);
    });

    it('403 not_work_owner for a non-owner', async () => {
      await expect(service.requestVerification('intruder', 'p1')).rejects.toMatchObject({
        code: 'not_work_owner',
      });
    });

    it('409 while a verification is processing', async () => {
      prisma.workVerification.findUnique.mockResolvedValue({ status: 'processing' });
      await expect(service.requestVerification('u1', 'p1')).rejects.toMatchObject({
        code: 'verification_in_progress',
      });
    });

    it('re-verify allowed from any terminal status', async () => {
      prisma.workVerification.findUnique.mockResolvedValue({ status: 'failed' });
      const out = await service.requestVerification('u1', 'p1');
      expect(out.status).toBe('processing');
    });

    it('422 no_verifiable_source + terminal unverifiable row when nothing to verify', async () => {
      prisma.post.findFirst.mockResolvedValue({
        authorId: 'u1',
        portfolio: { githubUrl: null },
      });
      prisma.portfolioBlock.findMany.mockResolvedValue([]);
      await expect(service.requestVerification('u1', 'p1')).rejects.toMatchObject({
        code: 'no_verifiable_source',
      });
      expect(prisma.workVerification.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          create: expect.objectContaining({ status: 'unverifiable' }),
        }),
      );
      expect(dispatcher.emit).not.toHaveBeenCalled();
    });

    it('docsUrl → gdoc source (URL beats file blocks)', async () => {
      const docsUrl = 'https://docs.google.com/document/d/1AbCdEfGhIjKlMn/edit';
      prisma.post.findFirst.mockResolvedValue({
        authorId: 'u1',
        portfolio: { githubUrl: null, docsUrl },
      });
      prisma.workVerification.upsert.mockResolvedValue({
        postId: 'p1',
        status: 'processing',
        sourceType: 'gdoc',
        sourceRef: docsUrl,
        requestedAt: new Date(),
      });
      const out = await service.requestVerification('u1', 'p1');
      expect(out.sourceType).toBe('gdoc');
      const upsert = prisma.workVerification.upsert.mock.calls[0][0];
      expect(upsert.create).toMatchObject({ sourceType: 'gdoc', sourceRef: docsUrl });
    });

    it('docsUrl with a Slides link → gslides source', async () => {
      const docsUrl = 'https://docs.google.com/presentation/d/1AbCdEfGhIjKlMn/edit#slide=1';
      prisma.post.findFirst.mockResolvedValue({
        authorId: 'u1',
        portfolio: { githubUrl: null, docsUrl },
      });
      prisma.workVerification.upsert.mockResolvedValue({
        postId: 'p1',
        status: 'processing',
        sourceType: 'gslides',
        sourceRef: docsUrl,
        requestedAt: new Date(),
      });
      await service.requestVerification('u1', 'p1');
      const upsert = prisma.workVerification.upsert.mock.calls[0][0];
      expect(upsert.create).toMatchObject({ sourceType: 'gslides' });
    });

    it('pptx block fallback when no URL sources exist', async () => {
      prisma.post.findFirst.mockResolvedValue({
        authorId: 'u1',
        portfolio: { githubUrl: null, docsUrl: null },
      });
      prisma.portfolioBlock.findMany.mockResolvedValue([{ mediaId: 'deck-1' }]);
      prisma.mediaAsset.findMany.mockResolvedValue([
        {
          id: 'deck-1',
          contentType:
            'application/vnd.openxmlformats-officedocument.presentationml.presentation',
        },
      ]);
      prisma.workVerification.upsert.mockResolvedValue({
        postId: 'p1',
        status: 'processing',
        sourceType: 'pptx',
        sourceRef: 'deck-1',
        requestedAt: new Date(),
      });
      await service.requestVerification('u1', 'p1');
      const upsert = prisma.workVerification.upsert.mock.calls[0][0];
      expect(upsert.create).toMatchObject({ sourceType: 'pptx', sourceRef: 'deck-1' });
    });

    it('pdf fallback: first file block whose media is a PDF (§0-10)', async () => {
      prisma.post.findFirst.mockResolvedValue({
        authorId: 'u1',
        portfolio: { githubUrl: null },
      });
      prisma.portfolioBlock.findMany.mockResolvedValue([
        { mediaId: 'img-1' },
        { mediaId: 'pdf-1' },
      ]);
      prisma.mediaAsset.findMany.mockResolvedValue([
        { id: 'img-1', contentType: 'image/png' },
        { id: 'pdf-1', contentType: 'application/pdf' },
      ]);
      prisma.workVerification.upsert.mockResolvedValue({
        postId: 'p1',
        status: 'processing',
        sourceType: 'pdf',
        sourceRef: 'pdf-1',
        requestedAt: new Date(),
      });
      const out = await service.requestVerification('u1', 'p1');
      expect(out.sourceType).toBe('pdf');
      expect(out.sourceRef).toBe('pdf-1');
    });
  });

  describe('getVerification', () => {
    const completedRow = {
      postId: 'p1',
      status: 'completed',
      sourceType: 'github',
      sourceRef: 'https://github.com/h/repo',
      confidence: 72,
      workScore: 84,
      scoreComponents: { source: 1 },
      strongSignals: [{ code: 'email_matched', message: 'm' }],
      weakSignals: [{ code: 'no_license', message: 'm' }],
      concerns: [],
      detectedSkills: ['react', 'postgresql'],
      skillScores: [{ skill: 'react', score: 82 }],
      stepOutputs: { raw: true },
      reportVersion: 'v1',
      failureReason: null,
      requestedAt: new Date(),
      completedAt: new Date('2026-07-01T00:00:00Z'),
    };

    beforeEach(() => {
      jest
        .spyOn(workAccess, 'loadVisibleWorkOr404')
        .mockResolvedValue({ authorId: 'u1', status: 'published' });
      prisma.workVerification.findUnique.mockResolvedValue({ ...completedRow });
      prisma.portfolio.findUnique.mockResolvedValue({
        githubUrl: 'https://github.com/h/repo',
      });
      prisma.workSkill.findMany.mockResolvedValue([
        { skill: 'react.js' },
        { skill: 'copywriting' },
      ]);
    });

    it('owner sees the full report + skill evidence + suggestions surface', async () => {
      const out: any = await service.getVerification('u1', 'p1');
      expect(out.verified).toBe(true);
      expect(out.confidence).toBe(72);
      expect(out.weakSignals).toHaveLength(1);
      expect(out.stepOutputs).toEqual({ raw: true });
      expect(out.skills).toEqual([
        // Per-skill score rides the alias map (react.js ⇒ react); unscored tags → null.
        { skill: 'react.js', evidenceBacked: true, score: 82 },
        { skill: 'copywriting', evidenceBacked: false, score: null },
      ]);
      expect(out.suggestedSkills).toEqual(['postgresql']);
      expect(out.improvementSuggestions).toEqual([]); // verified ⇒ empty
      expect(out.stale).toBe(false);
    });

    it('public (verified) sees scores + strong signals but NOT weak/concerns/stepOutputs', async () => {
      const out: any = await service.getVerification('viewer', 'p1');
      expect(out.confidence).toBe(72);
      expect(out.strongSignals).toBeDefined();
      expect(out.weakSignals).toBeUndefined();
      expect(out.concerns).toBeUndefined();
      expect(out.stepOutputs).toBeUndefined();
      expect(out.suggestedSkills).toBeUndefined();
    });

    it('public (completed but below threshold) sees ONLY the base subset (§0-16)', async () => {
      prisma.workVerification.findUnique.mockResolvedValue({
        ...completedRow,
        confidence: 40,
      });
      const out: any = await service.getVerification('viewer', 'p1');
      expect(out.verified).toBe(false);
      expect(out.confidence).toBeUndefined();
      expect(out.workScore).toBeUndefined();
      expect(out.strongSignals).toBeUndefined();
      expect(out.status).toBe('completed');
    });

    it('owner below threshold gets improvementSuggestions from weak-signal codes', async () => {
      prisma.workVerification.findUnique.mockResolvedValue({
        ...completedRow,
        confidence: 40,
        weakSignals: [{ code: 'author_email_not_matched', message: 'm' }],
      });
      const out: any = await service.getVerification('u1', 'p1');
      expect(out.verified).toBe(false);
      expect(out.improvementSuggestions.length).toBeGreaterThan(0);
      expect(out.improvementSuggestions[0]).toMatch(/public email/i);
    });

    it('stale when the current source no longer matches the snapshot', async () => {
      prisma.portfolio.findUnique.mockResolvedValue({
        githubUrl: 'https://github.com/h/DIFFERENT',
      });
      const out: any = await service.getVerification('u1', 'p1');
      expect(out.stale).toBe(true);
    });

    it('404 when no report exists', async () => {
      prisma.workVerification.findUnique.mockResolvedValue(null);
      await expect(service.getVerification('u1', 'p1')).rejects.toThrow(NotFoundException);
    });
  });

  describe('getVerificationEmbed', () => {
    it('returns chips only for verified rows, null otherwise', async () => {
      prisma.workVerification.findMany.mockResolvedValue([
        { postId: 'p1', confidence: 72, workScore: 84 },
      ]);
      const out = await service.getVerificationEmbed(['p1', 'p2']);
      expect(out['p1']).toEqual({ confidence: 72, workScore: 84 });
      expect(out['p2']).toBeNull();
      // The query itself filters on completed + threshold.
      const where = prisma.workVerification.findMany.mock.calls[0][0].where;
      expect(where.status).toBe('completed');
      expect(where.confidence.gte).toBeGreaterThan(0);
    });
  });
});
