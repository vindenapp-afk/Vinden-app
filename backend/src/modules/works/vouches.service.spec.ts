import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { VouchesService } from './vouches.service';
import { DomainException } from '../../common/exceptions/domain.exception';

const POST = '00000000-0000-0000-0000-0000000000a1';
const AUTHOR = '00000000-0000-0000-0000-0000000000b1';
const VOUCHER = '00000000-0000-0000-0000-0000000000c1';

const uniqueViolation = () =>
  new Prisma.PrismaClientKnownRequestError('duplicate', { code: 'P2002', clientVersion: 'test' });

describe('VouchesService', () => {
  let prisma: {
    $queryRaw: jest.Mock;
    portfolioContributor: { findUnique: jest.Mock };
    workSkill: { findUnique: jest.Mock };
    workVouch: { create: jest.Mock; deleteMany: jest.Mock; count: jest.Mock };
  };
  let dispatcher: { emit: jest.Mock };
  let service: VouchesService;

  beforeEach(() => {
    prisma = {
      // loadVisibleWorkOr404 (visible work row), then liveVouchCount if it is raw
      $queryRaw: jest.fn().mockResolvedValue([{ author_id: AUTHOR, status: 'published', count: 3n }]),
      portfolioContributor: { findUnique: jest.fn().mockResolvedValue(null) },
      workSkill: { findUnique: jest.fn().mockResolvedValue({ skill: 'react' }) },
      workVouch: {
        create: jest.fn().mockResolvedValue({}),
        deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
        count: jest.fn().mockResolvedValue(3),
      },
    };
    dispatcher = { emit: jest.fn().mockResolvedValue(undefined) };
    service = new VouchesService(prisma as never, dispatcher as never);
  });

  describe('vouch', () => {
    it('records a vouch for a skill listed on the work and notifies the author', async () => {
      const res = await service.vouch(VOUCHER, POST, { skill: 'react', note: 'great' } as never);
      expect(res.vouched).toBe(true);
      expect(prisma.workVouch.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ postId: POST, voucherId: VOUCHER, skill: 'react', note: 'great', weight: 1 }),
      });
      expect(dispatcher.emit).toHaveBeenCalledWith(
        expect.objectContaining({ type: 'work.vouched', payload: expect.objectContaining({ targetUserId: AUTHOR, skill: 'react' }) }),
      );
    });

    it('refuses the author vouching for their own work (403)', async () => {
      await expect(service.vouch(AUTHOR, POST, { skill: 'react' } as never)).rejects.toMatchObject({
        code: 'cannot_vouch_own_work',
      });
      expect(prisma.workVouch.create).not.toHaveBeenCalled();
    });

    it('refuses a contributor vouching for a work they contributed to', async () => {
      prisma.portfolioContributor.findUnique.mockResolvedValue({ userId: VOUCHER });
      await expect(service.vouch(VOUCHER, POST, { skill: 'react' } as never)).rejects.toBeInstanceOf(DomainException);
      expect(prisma.workVouch.create).not.toHaveBeenCalled();
    });

    it('refuses a skill that is not listed on the work (422)', async () => {
      prisma.workSkill.findUnique.mockResolvedValue(null);
      await expect(service.vouch(VOUCHER, POST, { skill: 'cobol' } as never)).rejects.toMatchObject({
        code: 'skill_not_on_work',
      });
    });

    it('is idempotent: a duplicate vouch succeeds without a second event', async () => {
      prisma.workVouch.create.mockRejectedValue(uniqueViolation());
      const res = await service.vouch(VOUCHER, POST, { skill: 'react' } as never);
      expect(res.vouched).toBe(true);
      expect(dispatcher.emit).not.toHaveBeenCalled();
    });

    it('404s for a work the voucher cannot see', async () => {
      prisma.$queryRaw.mockResolvedValueOnce([]);
      await expect(service.vouch(VOUCHER, POST, { skill: 'react' } as never)).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('withdraw', () => {
    it('removes only the caller\'s vouch for that skill (normalised) and emits once', async () => {
      expect(await service.withdraw(VOUCHER, POST, '  React ')).toEqual({ removed: true });
      expect(prisma.workVouch.deleteMany).toHaveBeenCalledWith({ where: { postId: POST, voucherId: VOUCHER, skill: 'react' } });
      expect(dispatcher.emit).toHaveBeenCalledWith(expect.objectContaining({ type: 'work.vouch_withdrawn' }));
    });

    it('is a no-op without an event when there was nothing to remove', async () => {
      prisma.workVouch.deleteMany.mockResolvedValue({ count: 0 });
      expect(await service.withdraw(VOUCHER, POST, 'react')).toEqual({ removed: false });
      expect(dispatcher.emit).not.toHaveBeenCalled();
    });

    it('400s on a blank skill', async () => {
      await expect(service.withdraw(VOUCHER, POST, '   ')).rejects.toBeInstanceOf(BadRequestException);
    });
  });
});
